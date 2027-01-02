import { ApiError, handleRest, readCatalog } from './postgrest.js'
import { asUser } from './database.js'
import { scoreLead } from './scoring.js'

export const DEMO_URL = 'https://demo.orbit.local'
export const DEMO_KEY = 'demo-anon-key'
export const DEMO_PASSWORD = 'demo'

const json = (status, body, headers = {}) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  })

const base64url = (value) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Token con forma de JWT, sin firma: solo existe dentro de esta pestaña. */
const issueToken = (user, expiresAt) =>
  [base64url({ alg: 'HS256', typ: 'JWT' }), base64url({ sub: user.id, role: 'authenticated', exp: expiresAt }), 'ZGVtbw'].join('.')

export function userIdFromToken(token) {
  try {
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub ?? null
  } catch {
    return null
  }
}

const toAuthUser = (row) => ({
  id: row.id,
  aud: 'authenticated',
  role: 'authenticated',
  email: row.email,
  user_metadata: row.raw_user_meta_data,
  app_metadata: { provider: 'email' },
  created_at: row.created_at
})

/**
 * Reemplazo de `fetch` para supabase-js: responde Auth, REST y la Edge Function
 * desde una base PGlite local. `ready` resuelve a la instancia ya migrada y con datos.
 */
export function createDemoFetch(ready) {
  let catalog

  const findUser = async (db, column, value) =>
    (await db.query(`SELECT * FROM auth.users WHERE ${column} = $1`, [value])).rows[0]

  async function handleAuth(db, path, search, body, userId) {
    if (path === '/auth/v1/logout') return json(204, null)

    if (path === '/auth/v1/user') {
      const user = userId && (await findUser(db, 'id', userId))
      return user ? json(200, toAuthUser(user)) : json(401, { code: 401, msg: 'invalid JWT' })
    }

    if (path === '/auth/v1/token') {
      const user = search.get('grant_type') === 'refresh_token'
        ? await findUser(db, 'id', userIdFromToken(`.${body.refresh_token}.`))
        : body.password === DEMO_PASSWORD && (await findUser(db, 'email', body.email))
      if (!user) return json(400, { code: 'invalid_credentials', msg: 'Invalid login credentials' })
      const expiresAt = Math.floor(Date.now() / 1000) + 3600
      return json(200, {
        access_token: issueToken(user, expiresAt),
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: expiresAt,
        refresh_token: base64url({ sub: user.id }),
        user: toAuthUser(user)
      })
    }
    return json(404, { msg: 'Not available in demo mode' })
  }

  async function handleQualifier(db, body, userId) {
    // Como en producción: el usuario debe poder ver el lead; quien escribe es el backend.
    const { rows } = await asUser(db, userId, (tx) =>
      tx.query('SELECT id FROM public.leads WHERE id = $1', [body?.lead_id]))
    if (!rows.length) return json(404, { error: 'Lead no encontrado' })
    await qualifyLead(db, body.lead_id)
    return json(200, { success: true })
  }

  return async function demoFetch(input, init = {}) {
    const request = new Request(input, init)
    const url = new URL(request.url)
    const { db } = await ready
    const text = await request.text()
    const body = text ? JSON.parse(text) : undefined
    const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '')
    const userId = userIdFromToken(token)

    try {
      if (url.pathname.startsWith('/auth/v1/')) return await handleAuth(db, url.pathname, url.searchParams, body, userId)
      if (url.pathname === '/functions/v1/quick-processor') return await handleQualifier(db, body, userId)

      catalog ??= await readCatalog(db)
      const result = await asUser(db, userId, (tx) => handleRest(tx, catalog, {
        method: request.method,
        table: url.pathname.replace('/rest/v1/', ''),
        search: url.searchParams,
        headers: request.headers,
        body
      }), userId ? 'authenticated' : 'anon')
      return json(result.status, result.body, result.headers)
    } catch (error) {
      if (error instanceof ApiError) return json(error.status, error.body)
      const status = { 42501: 403, 23503: 409, 23505: 409 }[error.code] || 400
      return json(status, { code: error.code, message: error.message, details: error.detail ?? null, hint: error.hint ?? null })
    }
  }
}

/** Hace lo que en producción hace el sub-workflow `sub_lead_qualifier` de n8n. */
export async function qualifyLead(db, leadId) {
  const { rows: [lead] } = await db.query('SELECT * FROM public.leads WHERE id = $1', [leadId])
  if (!lead) return
  const analysis = scoreLead(lead)
  await db.query(
    `UPDATE public.leads SET ai_score = $2, ai_category = $3, ai_summary = $4, ai_next_step = $5, ai_analyzed_at = now()
     WHERE id = $1`,
    [leadId, analysis.score, analysis.category, analysis.summary, analysis.nextStep])
  await db.query(
    `INSERT INTO public.automation_logs (automation_id, status, payload)
     SELECT id, 'success', jsonb_build_object('trigger_event', 'demo_qualifier', 'lead_id', $1::text, 'ai_score', $2::int)
     FROM public.automations WHERE name = 'Lead Qualifier Agent'`,
    [leadId, analysis.score])
}
