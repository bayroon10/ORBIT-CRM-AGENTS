import { describe, expect, it, vi } from 'vitest'

vi.mock('../../src/lib/supabase.js', () => ({ supabase: {} }))
const { toHotLeadAlert } = await import('../../src/composables/useRealtimeAlerts.js')

describe('toHotLeadAlert', () => {
  const now = Date.parse('2026-12-24T12:00:00Z')
  const lead = (props) => ({ id: '1', full_name: 'Ana', ai_score: 80, ai_analyzed_at: '2026-12-24T11:59:30Z', ...props })

  it('avisa cuando el análisis es reciente y el puntaje alto', () => {
    expect(toHotLeadAlert(lead(), now)).toMatchObject({ name: 'Ana', score: 80 })
    expect(toHotLeadAlert(lead({ ai_score: 70 }), now)).not.toBeNull()
  })
  it('no avisa por puntaje bajo, sin análisis, ni al editar un lead analizado hace rato', () => {
    expect(toHotLeadAlert(lead({ ai_score: 69 }), now)).toBeNull()
    expect(toHotLeadAlert(lead({ ai_score: null }), now)).toBeNull()
    expect(toHotLeadAlert(lead({ ai_analyzed_at: null }), now)).toBeNull()
    expect(toHotLeadAlert(lead({ ai_analyzed_at: '2026-12-24T10:00:00Z' }), now)).toBeNull()
  })
})
