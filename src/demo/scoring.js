/**
 * Sustituto de Gemini para el modo demo: reglas fijas, no un modelo.
 * El texto lo dice para que nadie confunda esto con el agente real.
 */
const SOURCES = { referido: 25, linkedin: 18, web: 12, chat: 12, evento: 15 }
const FREE_MAIL = /@(gmail|hotmail|outlook|yahoo|live)\./i

export function scoreLead(lead) {
  const reasons = []
  let score = 20

  if (lead.email) {
    const corporate = !FREE_MAIL.test(lead.email)
    score += corporate ? 25 : 8
    reasons.push(corporate ? 'correo corporativo' : 'correo personal')
  }
  if (lead.phone) {
    score += 10
    reasons.push('teléfono disponible')
  }
  if (lead.company_id) {
    score += 12
    reasons.push('empresa identificada')
  }
  const source = SOURCES[lead.source?.toLowerCase()] ?? 0
  if (source) {
    score += source
    reasons.push(`origen ${lead.source.toLowerCase()}`)
  }
  score = Math.min(100, score)

  const category = score >= 70 ? 'Hot' : score >= 40 ? 'Warm' : 'Cold'
  return {
    score,
    category,
    summary: `Análisis simulado: ${reasons.join(', ') || 'faltan datos de contacto'}.`,
    nextStep: {
      Hot: 'Llamar hoy y proponer una reunión de descubrimiento.',
      Warm: 'Enviar un caso de éxito de su rubro y agendar seguimiento en 3 días.',
      Cold: 'Completar los datos de contacto antes de invertir más tiempo.'
    }[category]
  }
}
