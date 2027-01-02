// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import { byText, click, mountApp, text, until } from './helpers.js'

// Supabase entrega 1.000 filas como máximo por consulta, sin avisar. Con más ventas que
// eso, sumar en el navegador da un total menor al real y que parece correcto.
const EXTRA = 1200
let ctx
let expected

beforeAll(async () => {
  ctx = await mountApp()
  await until(() => expect(byText('button', 'Diego, vendedor')).toBeTruthy())
  await click(byText('button', 'Diego, vendedor'))
  await until(() => expect(text('h1')).toBe('Panel de Control'))

  const { data: before } = await ctx.supabase.from('deals').select('value, stage').in('stage', ['ganado', 'perdido'])
  const won = before.filter((deal) => deal.stage === 'ganado')
  expected = {
    count: won.length + EXTRA,
    amount: won.reduce((sum, deal) => sum + deal.value, 0) + EXTRA * 10_000,
    lost: before.length - won.length
  }

  const { data: { user } } = await ctx.supabase.auth.getUser()
  const { error } = await ctx.supabase.from('deals').insert(
    Array.from({ length: EXTRA }, (_, i) => ({ title: `Venta ${i}`, value: 10_000, stage: 'ganado', owner_id: user.id })))
  expect(error).toBeNull()
})

const pesos = (amount) => '$' + new Intl.NumberFormat('es-CL').format(amount)
const metric = (title) => byText('.metric-card', title)?.textContent.replace(/\s+/g, ' ')

describe('con más de 1.000 ventas', () => {
  it('Ventas suma todas, no solo las que alcanza a descargar', async () => {
    await ctx.router.push('/sales')
    await until(() => expect(metric('Monto Total')).toContain(pesos(expected.amount)))
    expect(metric('Total Ventas')).toContain(new Intl.NumberFormat('es-CL').format(expected.count))
    expect(metric('Tasa de Cierre')).toContain(`${Math.round(expected.count / (expected.count + expected.lost) * 100)}%`)
  })

  it('la tabla avisa que muestra solo las más recientes', async () => {
    await until(() => expect(text('main')).toContain(`Se muestran las 1.000 más recientes de ${new Intl.NumberFormat('es-CL').format(expected.count)}`))
  })

  it('el dashboard muestra el mismo total', async () => {
    await ctx.router.push('/')
    await until(() => expect(metric('Ventas Cerradas')).toContain(pesos(expected.amount)))
  })
})
