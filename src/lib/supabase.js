import { createClient } from '@supabase/supabase-js'

/**
 * Modo demo (`npm run demo`): mismo cliente y mismas consultas, pero contra un Postgres
 * que corre en el navegador. Vite reemplaza la constante al compilar, así que en el
 * build normal esta rama y todo `src/demo` desaparecen del bundle.
 */
export const IS_DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

async function createSupabase() {
  if (import.meta.env.VITE_DEMO_MODE === 'true') {
    const { createDemoOptions, DEMO_KEY, DEMO_URL } = await import('../demo/index.js')
    return createClient(DEMO_URL, DEMO_KEY, createDemoOptions())
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      '[Supabase Configuration Error]: VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY deben estar definidas en tu archivo .env'
    )
  }
  return createClient(supabaseUrl, supabaseAnonKey)
}

export const supabase = await createSupabase()
