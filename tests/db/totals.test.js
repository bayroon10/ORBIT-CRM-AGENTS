import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser } from '../../src/demo/database.js'
import { ADMIN, ANA, LUIS, createTestDb } from './helpers.js'

let db
beforeAll(async () => {
  db = await createTestDb()
  await db.query(`
    INSERT INTO public.deals (title, value, stage, owner_id)
    SELECT 'Venta ' || n, 1000, 'ganado', $1::uuid FROM generate_series(1, 1500) n`, [ANA])
  await db.query(`
    INSERT INTO public.deals (title, value, stage, owner_id) VALUES
      ('a', 500, 'ganado', $2), ('b', 900, 'perdido', $2),
      ('c', 1, 'prospecto', $1), ('d', 1, 'cotizado', $1), ('e', 1, 'negociando', $1), ('f', NULL, 'ganado', $1)`, [ANA, LUIS])
  await db.query(`
    INSERT INTO public.leads (full_name, status, ai_score, ai_category, owner_id) VALUES
      ('Cero', 'nuevo', 0, 'Cold', $1), ('Alto', 'contactado', 91, 'Hot', $1), ('Medio', 'nuevo', 50, 'Warm', $1),
      ('Sin analizar', 'nuevo', NULL, NULL, $1), ('De Luis', 'nuevo', 80, 'Hot', $2)`, [ANA, LUIS])
  const { rows: [deal] } = await db.query(`SELECT id FROM public.deals WHERE title = 'c'`)
  await asUser(db, ANA, (tx) => tx.query(`INSERT INTO public.quotes (deal_id, amount, status) VALUES ($1, 10, 'sent'), ($1, 10, 'draft')`, [deal.id]))
})
afterAll(() => db.close())

const totals = async (user, role) => (await asUser(db, user, (tx) => tx.query('SELECT * FROM public.crm_totals'), role)).rows

describe('crm_totals', () => {
  it('suma todo lo de la vendedora, también sobre 1.000 filas', async () => {
    expect(await totals(ANA)).toEqual([expect.objectContaining({
      deals_won: 1501, deals_lost: 0, deals_open: 3, deals_won_value: '1500000', quotes_sent: 1
    })])
  })

  it('no le muestra a un vendedor nada de otro', async () => {
    expect(await totals(LUIS)).toEqual([expect.objectContaining({
      deals_won: 1, deals_lost: 1, deals_open: 0, deals_won_value: '500', leads_total: 1, leads_hot: 1, quotes_sent: 0
    })])
  })

  it('le da a un administrador el total del equipo', async () => {
    expect(await totals(ADMIN)).toEqual([expect.objectContaining({
      deals_won: 1502, deals_lost: 1, deals_won_value: '1500500', leads_total: 5, quotes_sent: 1
    })])
  })

  it('cuenta un puntaje 0 como analizado y deja fuera del promedio a los pendientes', async () => {
    expect(await totals(ANA)).toEqual([expect.objectContaining({
      leads_total: 4, leads_new: 3, leads_analyzed: 3, leads_avg_score: 47, leads_hot: 1, leads_warm: 1, leads_cold: 1
    })])
  })

  it('devuelve ceros, y no vacíos, a quien todavía no tiene datos', async () => {
    const id = '00000000-0000-4000-8000-000000000009'
    await db.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'nueva@test.cl')`, [id])
    const [row] = await totals(id)
    expect(Object.values(row).map(Number)).toEqual(Array(12).fill(0))
  })

  it('no se puede leer sin iniciar sesión', async () => {
    await expect(totals(null, 'anon')).rejects.toThrow(/permission denied/)
  })
})
