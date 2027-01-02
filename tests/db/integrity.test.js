import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser } from '../../src/demo/database.js'
import { ADMIN, ANA, LUIS, createTestDb } from './helpers.js'

let db
beforeAll(async () => { db = await createTestDb() })
afterAll(() => db.close())

const newDeal = async (owner, title = 'Negocio') =>
  (await db.query(`INSERT INTO public.deals (title, owner_id) VALUES ($1, $2) RETURNING *`, [title, owner])).rows[0]

describe('numeración de cotizaciones', () => {
  it('dos vendedores crean cotizaciones sin chocar', async () => {
    const [dealAna, dealLuis] = [await newDeal(ANA), await newDeal(LUIS)]
    const quote = (user, deal) => asUser(db, user, (tx) =>
      tx.query(`INSERT INTO public.quotes (deal_id, amount) VALUES ($1, 1000) RETURNING quote_number`, [deal.id]))
    const first = (await quote(ANA, dealAna)).rows[0].quote_number
    const second = (await quote(LUIS, dealLuis)).rows[0].quote_number
    expect(first).toMatch(/^COT-\d{4}-0001$/)
    expect(second).toMatch(/^COT-\d{4}-0002$/)
  })

  it('sigue la serie después de 9999 y tolera números escritos a mano', async () => {
    const deal = await newDeal(ANA)
    const year = new Date().getFullYear()
    await db.query(`INSERT INTO public.quotes (deal_id, quote_number) VALUES ($1, $2), ($1, $3)`,
      [deal.id, `COT-${year}-9999`, `COT-${year}-REV`])
    const { rows } = await db.query(`INSERT INTO public.quotes (deal_id) VALUES ($1) RETURNING quote_number`, [deal.id])
    expect(rows[0].quote_number).toBe(`COT-${year}-10000`)
  })
})

describe('tareas', () => {
  it('un admin asigna tareas a otra persona', async () => {
    await asUser(db, ADMIN, (tx) =>
      tx.query(`INSERT INTO public.tasks (title, assigned_to) VALUES ('Llamar', $1)`, [ANA]))
    const { rows } = await asUser(db, ANA, (tx) => tx.query(`SELECT title FROM public.tasks`))
    expect(rows).toEqual([{ title: 'Llamar' }])
  })

  it('una vendedora no puede asignar tareas a otros', async () => {
    await expect(asUser(db, ANA, (tx) =>
      tx.query(`INSERT INTO public.tasks (title, assigned_to) VALUES ('Para Luis', $1)`, [LUIS]))).rejects.toThrow()
  })
})

describe('empresas', () => {
  it('un admin ve y edita las de todo el equipo; una vendedora, solo las suyas', async () => {
    await asUser(db, ANA, (tx) => tx.query(`INSERT INTO public.companies (name, owner_id) VALUES ('De Ana', $1)`, [ANA]))
    const names = async (id) =>
      (await asUser(db, id, (tx) => tx.query('SELECT name FROM public.companies'))).rows.map((r) => r.name)
    expect(await names(ADMIN)).toContain('De Ana')
    expect(await names(LUIS)).not.toContain('De Ana')
  })
})

describe('negocios', () => {
  it('updated_at avanza al editar', async () => {
    const deal = await newDeal(ANA)
    await db.query(`UPDATE public.deals SET updated_at = '2020-06-01' WHERE id = $1`, [deal.id])
    await asUser(db, ANA, (tx) => tx.query(`UPDATE public.deals SET value = 5 WHERE id = $1`, [deal.id]))
    const { rows } = await db.query('SELECT updated_at FROM public.deals WHERE id = $1', [deal.id])
    expect(rows[0].updated_at.getFullYear()).toBeGreaterThan(2020)
  })

  it('el análisis de riesgo de la IA no cuenta como actividad comercial', async () => {
    const deal = await newDeal(ANA)
    await db.query(`UPDATE public.deals SET updated_at = '2020-06-01' WHERE id = $1`, [deal.id])
    await db.query(`UPDATE public.deals SET ai_risk_score = 80, ai_analyzed_at = now() WHERE id = $1`, [deal.id])
    const { rows } = await db.query('SELECT updated_at FROM public.deals WHERE id = $1', [deal.id])
    expect(rows[0].updated_at.getFullYear()).toBe(2020)
  })

  it('registrar una llamada cuenta como movimiento; lo que escribe un agente, no', async () => {
    const deal = await newDeal(ANA)
    const reset = () => db.query(`UPDATE public.deals SET updated_at = '2020-06-01' WHERE id = $1`, [deal.id])
    const year = async () => (await db.query('SELECT updated_at FROM public.deals WHERE id = $1', [deal.id])).rows[0].updated_at.getFullYear()

    await reset()
    await db.query(`INSERT INTO public.activities (type, description, deal_id) VALUES ('ai', 'Análisis', $1)`, [deal.id])
    expect(await year()).toBe(2020)

    await asUser(db, ANA, (tx) => tx.query(
      `INSERT INTO public.activities (type, description, deal_id, created_by) VALUES ('llamada', 'Hablamos', $1, $2)`, [deal.id, ANA]))
    expect(await year()).toBeGreaterThan(2020)
  })

  it('nadie escribe en la bitácora a nombre de otra persona', async () => {
    await expect(asUser(db, ANA, (tx) => tx.query(
      `INSERT INTO public.activities (type, description, created_by) VALUES ('nota', 'Falsa', $1)`, [LUIS]))).rejects.toThrow()
  })

  it('cambiar de etapa deja registro en la actividad, con autor', async () => {
    const deal = await newDeal(ANA, 'Portal B2B')
    await asUser(db, ANA, (tx) => tx.query(`UPDATE public.deals SET stage = 'cotizado' WHERE id = $1`, [deal.id]))
    const { rows } = await asUser(db, ANA, (tx) =>
      tx.query('SELECT type, description, created_by FROM public.activities WHERE deal_id = $1', [deal.id]))
    expect(rows).toEqual([
      { type: 'cambio_etapa', description: 'Portal B2B: Prospecto → Cotizado', created_by: ANA }
    ])
  })
})

describe('automatizaciones', () => {
  it('registrar una ejecución actualiza la última corrida, sin retroceder', async () => {
    const { rows: [{ id }] } = await db.query(`INSERT INTO public.automations (name) VALUES ('Agente') RETURNING id`)
    const log = (status, date) => db.query(
      `INSERT INTO public.automation_logs (automation_id, status, created_at) VALUES ($1, $2, $3)`, [id, status, date])
    await log('success', '2026-06-02T12:00:00Z')
    await log('failed', '2026-06-01T12:00:00Z')
    const { rows } = await db.query('SELECT last_run_at, last_run_status FROM public.automations WHERE id = $1', [id])
    expect(rows[0]).toEqual({ last_run_at: new Date('2026-06-02T12:00:00Z'), last_run_status: 'success' })
  })
})

describe('Realtime', () => {
  it('publica las tablas a las que se suscribe el frontend', async () => {
    const { rows } = await db.query(
      `SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime'`)
    expect(rows.map((r) => r.tablename).sort()).toEqual(['activities', 'leads', 'whatsapp_conversations'])
  })
})
