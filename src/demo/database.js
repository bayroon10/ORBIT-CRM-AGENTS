import bootstrapSql from './bootstrap.sql?raw'

// Las migraciones reales del repositorio, en orden de timestamp. El demo y las pruebas
// corren sobre el MISMO SQL que producción: si una política RLS está mal, aquí también.
const migrationFiles = import.meta.glob('../../supabase/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true
})

export const MIGRATIONS = Object.entries(migrationFiles)
  .map(([path, sql]) => ({ name: path.split('/').pop(), sql }))
  .sort((a, b) => a.name.localeCompare(b.name))

// Las extensiones de Supabase no existen en PGlite; bootstrap.sql aporta lo que se usa de ellas.
const withoutExtensions = (sql) =>
  sql.replace(/^\uFEFF/, '').replace(/^\s*CREATE EXTENSION[^;]*;/gim, '')

/**
 * Prepara una instancia de PGlite con el esquema del CRM.
 * @param {import('@electric-sql/pglite').PGlite} db
 * @param {{ until?: string }} [options] nombre (prefijo) de la última migración a aplicar
 */
export async function setupSchema(db, { until } = {}) {
  await db.exec(bootstrapSql)
  for (const { name, sql } of MIGRATIONS) {
    await db.exec(withoutExtensions(sql))
    // El volcado base deja la sesión con search_path vacío y RLS apagado.
    await db.exec('RESET ALL;')
    if (until && name.startsWith(until)) break
  }
  // El trigger que crea el perfil vive en el esquema auth, que `supabase db dump` no exporta.
  await db.exec(`
    CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  `)
  return db
}

/**
 * Ejecuta `callback` como lo haría PostgREST: rol de Postgres + claims del JWT,
 * dentro de una transacción. Así las políticas RLS se evalúan de verdad.
 */
export function asUser(db, userId, callback, role = 'authenticated') {
  return db.transaction(async (tx) => {
    const claims = JSON.stringify(userId ? { sub: userId, role } : { role })
    await tx.query(`SELECT set_config('request.jwt.claims', $1, true)`, [claims])
    await tx.exec(`SET LOCAL ROLE ${role === 'authenticated' ? 'authenticated' : 'anon'}`)
    return callback(tx)
  })
}
