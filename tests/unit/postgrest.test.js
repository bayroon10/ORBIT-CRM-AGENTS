import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { startDatabase, createDemoOptions, DEMO_KEY, DEMO_URL } from '../../src/demo/index.js'

// El cliente es el supabase-js real: si el traductor entiende sus peticiones,
// las vistas ven en el demo lo mismo que verían en Supabase.
let db
let ready
const clients = []
const signIn = async (email) => {
  const options = createDemoOptions(ready)
  const client = createClient(DEMO_URL, DEMO_KEY, {
    ...options, auth: { ...options.auth, storageKey: email, persistSession: false }
  })
  clients.push(client)
  const { error } = await client.auth.signInWithPassword({ email, password: 'demo' })
  if (error) throw error
  return client
}

beforeAll(async () => {
  ready = startDatabase({ qualifyDelay: 50 })
  db = (await ready).db
})
afterAll(async () => {
  await Promise.all(clients.map((c) => c.removeAllChannels()))
  await db.close()
})

describe('demo: autenticación', () => {
  it('rechaza una contraseña incorrecta con el mensaje de Supabase', async () => {
    const client = createClient(DEMO_URL, DEMO_KEY, createDemoOptions(ready))
    clients.push(client)
    const { error } = await client.auth.signInWithPassword({ email: 'admin@demo.orbit', password: 'x' })
    expect(error.message).toBe('Invalid login credentials')
  })
  it('entrega el usuario de la sesión', async () => {
    const client = await signIn('admin@demo.orbit')
    const { data } = await client.auth.getUser()
    expect(data.user.user_metadata.full_name).toBe('Camila Rojas')
  })
})

describe('demo: consultas', () => {
  it('resuelve joins con delimitador, alias y orden', async () => {
    const admin = await signIn('admin@demo.orbit')
    const { data, error } = await admin.from('deals')
      .select('id, name:title, leads(full_name), companies!company_id(name)')
      .order('value', { ascending: false }).limit(1)
    expect(error).toBeNull()
    expect(data[0]).toMatchObject({
      name: 'Agenda médica en línea', leads: { full_name: 'Andrés Villalobos' }, companies: { name: 'Clínica Santa Emilia' }
    })
  })
  it('exige el delimitador cuando el join es ambiguo, como PostgREST', async () => {
    const admin = await signIn('admin@demo.orbit')
    const { error } = await admin.from('leads').select('id, companies(name)')
    expect(error.code).toBe('PGRST201')
  })
  it('cuenta con HEAD y filtra con in', async () => {
    const admin = await signIn('admin@demo.orbit')
    const { count } = await admin.from('deals').select('*', { count: 'exact', head: true }).in('stage', ['ganado', 'perdido'])
    expect(count).toBe(3)
  })
  it('single() sin filas devuelve PGRST116', async () => {
    const admin = await signIn('admin@demo.orbit')
    const { error } = await admin.from('leads').select('id').eq('id', crypto.randomUUID()).single()
    expect(error.code).toBe('PGRST116')
  })
  it('falla ante columnas o filtros que no conoce, en vez de ignorarlos', async () => {
    const admin = await signIn('admin@demo.orbit')
    expect((await admin.from('leads').select('nope')).error.code).toBe('42703')
    expect((await admin.from('leads').select('id').filter('full_name', 'fts', 'x')).error.code).toBe('PGRST100')
    expect((await admin.from('leads').insert({ nope: 1 })).error.code).toBe('PGRST204')
  })
  it('trata los valores como datos, no como SQL', async () => {
    const admin = await signIn('admin@demo.orbit')
    const name = `O'Higgins"); DROP TABLE leads;--`
    const { data, error } = await admin.from('leads').insert({ full_name: name }).select('id, full_name').single()
    expect(error).toBeNull()
    expect(data.full_name).toBe(name)
    expect((await admin.from('leads').select('id').eq('full_name', name)).data).toHaveLength(1)
  })
})

describe('demo: permisos y tiempo real', () => {
  it('aplica RLS: el vendedor ve menos que la admin', async () => {
    const [admin, seller] = [await signIn('admin@demo.orbit'), await signIn('vendedor@demo.orbit')]
    const all = (await admin.from('deals').select('id')).data.length
    const own = (await seller.from('deals').select('id')).data.length
    expect(all).toBe(9)
    expect(own).toBe(5)
  })
  it('un lead nuevo se califica solo y llega por Realtime únicamente a quien puede verlo', async () => {
    const [seller, other] = [await signIn('vendedor@demo.orbit'), await signIn('valentina@demo.orbit')]
    const seen = { seller: [], other: [] }
    const listen = (client, list) => new Promise((resolve) => client.channel('leads-test')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'leads' }, (p) => list.push(p.new))
      .subscribe((status) => status === 'SUBSCRIBED' && resolve()))
    await Promise.all([listen(seller, seen.seller), listen(other, seen.other)])

    const { data: { user } } = await seller.auth.getUser()
    const { error } = await seller.from('leads').insert({
      full_name: 'Nueva Prospecto', email: 'n@empresa.cl', phone: '1', source: 'Referido', owner_id: user.id })
    expect(error).toBeNull()
    await vi.waitFor(() => expect(seen.seller).toHaveLength(1), { timeout: 5000 })
    expect(seen.seller[0]).toMatchObject({ full_name: 'Nueva Prospecto', ai_score: 80, ai_category: 'Hot' })
    expect(seen.other).toHaveLength(0)
  })
})
