import { createClient } from '@supabase/supabase-js'

/**
 * Modo demo (`npm run demo`): mismo cliente y mismas consultas, pero contra un Postgres
 * que corre en el navegador. Vite reemplaza la constante al compilar, así que en el
 * build normal esta rama y todo `src/demo` desaparecen del bundle.
 */
async function connect() {
  if (import.meta.env.VITE_DEMO_MODE === 'true') {
    const { createDemoOptions, DEMO_KEY, DEMO_URL } = await import('../demo/index.js')
    const options = createDemoOptions()
    return { url: DEMO_URL, key: DEMO_KEY, options, fetch: options.global.fetch }
  }

  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) {
    throw new Error(
      '[Supabase Configuration Error]: VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY deben estar definidas en tu archivo .env'
    )
  }
  return { url, key, options: undefined, fetch: (...args) => fetch(...args) }
}

const connection = await connect()

export const supabase = createClient(connection.url, connection.key, connection.options)

/**
 * Llama a una Edge Function con la sesión del usuario. No usa supabase.functions.invoke()
 * porque agrega el encabezado x-client-info: si el CORS de la función desplegada no lo
 * permite, el navegador bloquea la llamada. Estos tres encabezados son los de siempre.
 */
export async function callEdgeFunction(name, body) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Sesión inválida. Vuelve a iniciar sesión.')

  const response = await connection.fetch(`${connection.url}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: connection.key
    },
    body: JSON.stringify(body)
  })
  if (!response.ok) throw new Error(`La función ${name} respondió ${response.status}`)

  const text = await response.text()
  const data = text ? JSON.parse(text) : {}
  if (data.error) throw new Error(data.error)
  return data
}
