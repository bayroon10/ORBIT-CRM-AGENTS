import { describe, expect, it } from 'vitest'
import { formatCurrency, formatDate, isPastDue, parseDate, toDateInput } from '../../src/utils/format.js'

describe('fechas en Chile', () => {
  it('la prueba corre al oeste de UTC (si no, no detecta nada)', () => {
    expect(new Date('2026-12-31').getDate()).toBe(30)
  })
  it('una fecha de calendario no se corre un día', () => {
    expect(toDateInput('2026-12-31')).toBe('2026-12-31')
    expect(formatDate('2026-12-31')).toMatch(/31/)
  })
  it('el vencimiento de una tarea (medianoche UTC) conserva su día', () => {
    expect(toDateInput('2026-12-31T00:00:00+00:00')).toBe('2026-12-31')
  })
  it('un instante real sí se convierte a la hora local', () => {
    expect(toDateInput('2026-12-31T01:30:00+00:00')).toBe('2026-12-30')
  })
  it('lo inválido no rompe la vista', () => {
    for (const value of [null, '', 'null', '0001-01-01T00:00:00+00:00']) {
      expect(parseDate(value)).toBeNull()
      expect(formatDate(value)).toBe('—')
    }
  })
  it('vence al terminar el día, no al empezar', () => {
    const now = new Date(2026, 11, 24, 15)
    expect(isPastDue('2026-12-23', now)).toBe(true)
    expect(isPastDue('2026-12-23T00:00:00+00:00', now)).toBe(true)
    expect(isPastDue('2026-12-24', now)).toBe(false)
  })
})

describe('moneda', () => {
  it('formatea pesos y distingue cero de vacío', () => {
    expect(formatCurrency(8400000)).toBe('$8.400.000')
    expect(formatCurrency(0)).toBe('$0')
    expect(formatCurrency(null)).toBe('—')
  })
})
