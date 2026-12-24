import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser } from '../../src/demo/database.js'
import { ADMIN, ANA, LUIS, createTestDb } from './helpers.js'

let db
beforeAll(async () => { db = await createTestDb() })
afterAll(() => db.close())

const roleOf = async (id) =>
  (await db.query('SELECT role FROM public.profiles WHERE id = $1', [id])).rows[0].role

describe('perfiles', () => {
  it('una vendedora no puede ascenderse a admin', async () => {
    await asUser(db, ANA, (tx) =>
      tx.query(`UPDATE public.profiles SET role = 'admin' WHERE id = $1`, [ANA])).catch(() => {})
    expect(await roleOf(ANA)).toBe('seller')
  })

  it('una vendedora no puede cambiarse de tenant', async () => {
    const { rows: [company] } = await db.query(`INSERT INTO public.companies (name) VALUES ('Otra') RETURNING id`)
    await asUser(db, ANA, (tx) =>
      tx.query(`UPDATE public.profiles SET tenant_id = $1 WHERE id = $2`, [company.id, ANA])).catch(() => {})
    const { rows } = await db.query('SELECT tenant_id FROM public.profiles WHERE id = $1', [ANA])
    expect(rows[0].tenant_id).toBeNull()
  })

  it('sí puede cambiar su nombre', async () => {
    await asUser(db, ANA, (tx) =>
      tx.query(`UPDATE public.profiles SET full_name = 'Ana María' WHERE id = $1`, [ANA]))
    const { rows } = await db.query('SELECT full_name FROM public.profiles WHERE id = $1', [ANA])
    expect(rows[0].full_name).toBe('Ana María')
  })

  it('un admin puede cambiar el rol de otra persona', async () => {
    await asUser(db, ADMIN, (tx) =>
      tx.query(`UPDATE public.profiles SET role = 'support' WHERE id = $1`, [LUIS]))
    expect(await roleOf(LUIS)).toBe('support')
    await db.query(`UPDATE public.profiles SET role = 'seller' WHERE id = $1`, [LUIS])
  })

  it('un admin ve a todo el equipo; una vendedora, solo su perfil', async () => {
    const count = async (id) =>
      (await asUser(db, id, (tx) => tx.query('SELECT id FROM public.profiles'))).rows.length
    expect(await count(ADMIN)).toBe(3)
    expect(await count(ANA)).toBe(1)
  })
})

describe('registros de automatizaciones', () => {
  it('solo un admin los lee', async () => {
    const { rows: [automation] } = await db.query(
      `INSERT INTO public.automations (name) VALUES ('Lead Qualifier') RETURNING id`)
    await db.query(
      `INSERT INTO public.automation_logs (automation_id, status, payload) VALUES ($1, 'success', '{"lead":"x"}')`,
      [automation.id])
    const count = async (id) =>
      (await asUser(db, id, (tx) => tx.query('SELECT id FROM public.automation_logs'))).rows.length
    expect(await count(ADMIN)).toBe(1)
    expect(await count(ANA)).toBe(0)
  })
})

describe('aislamiento entre vendedores', () => {
  it('nadie lee ni modifica leads y negocios ajenos', async () => {
    const { rows: [lead] } = await db.query(
      `INSERT INTO public.leads (full_name, owner_id) VALUES ('Lead de Luis', $1) RETURNING id`, [LUIS])
    const { rows: [deal] } = await db.query(
      `INSERT INTO public.deals (title, owner_id) VALUES ('Negocio de Luis', $1) RETURNING id`, [LUIS])
    await asUser(db, ANA, async (tx) => {
      expect((await tx.query('SELECT id FROM public.leads WHERE id = $1', [lead.id])).rows).toHaveLength(0)
      expect((await tx.query(`UPDATE public.deals SET value = 1 WHERE id = $1`, [deal.id])).affectedRows).toBe(0)
    })
  })

  it('sin sesión no se lee nada', async () => {
    for (const table of ['profiles', 'leads', 'deals', 'companies', 'tasks', 'quotes', 'activities']) {
      const { rows } = await asUser(db, null, (tx) => tx.query(`SELECT * FROM public.${table}`), 'anon')
      expect(rows, table).toHaveLength(0)
    }
  })
})
