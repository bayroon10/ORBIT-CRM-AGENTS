import { PGlite } from '@electric-sql/pglite'
import { setupSchema } from '../../src/demo/database.js'

export const ADMIN = '00000000-0000-4000-8000-000000000001'
export const ANA = '00000000-0000-4000-8000-000000000002'
export const LUIS = '00000000-0000-4000-8000-000000000003'

/** Base nueva con un admin y dos vendedores. MIGRATE_UNTIL permite probar el estado anterior. */
export async function createTestDb() {
  const db = new PGlite()
  await setupSchema(db, { until: process.env.MIGRATE_UNTIL })
  await db.query(
    `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
      ($1, 'admin@test.cl', '{"full_name":"Admin"}'),
      ($2, 'ana@test.cl',   '{"full_name":"Ana"}'),
      ($3, 'luis@test.cl',  '{"full_name":"Luis"}')`,
    [ADMIN, ANA, LUIS]
  )
  await db.query(`UPDATE public.profiles SET role = 'admin' WHERE id = $1`, [ADMIN])
  return db
}
