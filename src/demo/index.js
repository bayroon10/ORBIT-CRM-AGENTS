import { PGlite } from '@electric-sql/pglite'
import seedSql from './seed.sql?raw'
import { setupSchema } from './database.js'
import { createDemoFetch, DEMO_KEY, DEMO_URL, qualifyLead } from './server.js'
import { createDemoWebSocket, installChangeFeed } from './realtime.js'

export { DEMO_KEY, DEMO_URL }

/**
 * Arranca Postgres dentro de la pestaña (WebAssembly), aplica las migraciones del
 * repositorio y carga los datos de ejemplo. Vive en memoria: al recargar vuelve a cero.
 */
export async function startDatabase({ qualifyDelay = 2500 } = {}) {
  const db = new PGlite()
  await setupSchema(db)
  await db.exec(seedSql)
  await installChangeFeed(db)

  // En producción n8n califica los leads nuevos de forma asíncrona; aquí se imita la espera.
  await db.listen('demo_changes', (payload) => {
    const { table, type, id } = JSON.parse(payload)
    if (table === 'leads' && type === 'INSERT') {
      setTimeout(() => { if (!db.closed) qualifyLead(db, id).catch(console.error) }, qualifyDelay)
    }
  })
  return { db }
}

/** Opciones para createClient(): el cliente es el real, solo cambia el transporte. */
export function createDemoOptions(ready = startDatabase()) {
  return {
    global: { fetch: createDemoFetch(ready) },
    realtime: { transport: createDemoWebSocket(ready) },
    auth: { storageKey: 'orbit-demo-auth' }
  }
}
