import { describe, expect, it } from 'vitest'
import { buildForecast, valueDeal } from '../../src/utils/forecast.js'

const now = new Date(2026, 11, 24, 10)
const deal = (props) => ({
  id: '1', title: 'Negocio', value: 1000, stage: 'cotizado', probability: 50,
  expected_close: '2026-12-30', updated_at: '2026-12-23T12:00:00Z', ai_risk_score: null, ...props
})
const byKey = (forecast) => Object.fromEntries(forecast.buckets.map((b) => [b.key, b]))

describe('valueDeal', () => {
  it('pondera por probabilidad y descuenta la mitad del riesgo', () => {
    expect(valueDeal(deal())).toMatchObject({ weighted: 500, adjusted: 500, estimated: false })
    expect(valueDeal(deal({ ai_risk_score: 80 }))).toMatchObject({ weighted: 500, adjusted: 300 })
    expect(valueDeal(deal({ ai_risk_score: 0 })).adjusted).toBe(500)
  })
  it('sin probabilidad usa la de la etapa y lo declara', () => {
    expect(valueDeal(deal({ probability: 0 }))).toMatchObject({ probability: 40, weighted: 400, estimated: true })
    expect(valueDeal(deal({ probability: null, stage: 'negociando' })).weighted).toBe(700)
  })
  it('tolera montos vacíos o en texto', () => {
    expect(valueDeal(deal({ value: null })).weighted).toBe(0)
    expect(valueDeal(deal({ value: '2000' })).weighted).toBe(1000)
  })
})

describe('buildForecast', () => {
  it('separa por mes, vencidos, posteriores y sin fecha', () => {
    const buckets = byKey(buildForecast([
      deal(),
      deal({ expected_close: '2026-12-24' }),          // vence hoy: sigue vigente
      deal({ expected_close: '2026-12-23' }),          // ayer: vencido
      deal({ expected_close: '2027-01-01' }),          // primer día del mes siguiente
      deal({ expected_close: '2027-04-01' }),          // fuera del horizonte
      deal({ expected_close: null })
    ], { now }))
    expect(buckets['2026-12'].count).toBe(2)
    expect(buckets.overdue.count).toBe(1)
    expect(buckets['2027-01'].count).toBe(1)
    expect(buckets.later.count).toBe(1)
    expect(buckets.undated.count).toBe(1)
  })
  it('los totales suman exactamente lo que suman los tramos', () => {
    const forecast = buildForecast([deal(), deal({ expected_close: null, value: 333 }), deal({ expected_close: '2020-01-01', ai_risk_score: 90 })], { now })
    for (const field of ['count', 'value', 'weighted', 'adjusted']) {
      expect(forecast.buckets.reduce((sum, b) => sum + b[field], 0)).toBeCloseTo(forecast.totals[field])
    }
  })
  it('ignora negocios cerrados', () => {
    const { totals } = buildForecast([deal({ stage: 'ganado' }), deal({ stage: 'perdido' })], { now })
    expect(totals.count).toBe(0)
  })
  it('muestra los meses vacíos, pero no los tramos especiales vacíos', () => {
    const { buckets } = buildForecast([], { now })
    expect(buckets.map((b) => b.key)).toEqual(['2026-12', '2027-01', '2027-02', '2027-03'])
    expect(buckets[0].label).toMatch(/^Diciembre/)
  })
  it('ordena la atención por gravedad y luego por monto', () => {
    const { attention } = buildForecast([
      deal({ id: 'estimado', probability: 0, value: 9999 }),
      deal({ id: 'quieto', updated_at: '2026-11-01T12:00:00Z', value: 5000 }),
      deal({ id: 'riesgo', ai_risk_score: 70, value: 100 }),
      deal({ id: 'vencido', expected_close: '2026-12-01', value: 200 }),
      deal({ id: 'sano' })
    ], { now })
    expect(attention.map((a) => a.deal.id)).toEqual(['vencido', 'riesgo', 'quieto', 'estimado'])
  })
})
