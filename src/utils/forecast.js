import { getStage, HIGH_RISK_SCORE, OPEN_STAGES } from '../constants/deals.js'
import { isPastDue, parseDate } from './format.js'

/** Peso del riesgo: un negocio con riesgo 100 conserva la mitad de su valor ponderado. */
export const RISK_WEIGHT = 0.5
export const STALE_DAYS = 14
const DAY = 24 * 60 * 60 * 1000

/**
 * Valor esperado de un negocio.
 *
 * ponderado = valor × probabilidad
 * ajustado  = ponderado × (1 − RISK_WEIGHT × riesgo / 100)
 *
 * El riesgo pesa solo la mitad porque parte de él ya está en la probabilidad que puso el
 * vendedor: restarlo completo contaría dos veces la misma mala noticia. Sin análisis de
 * IA no hay ajuste: no se inventa un riesgo.
 */
export function valueDeal(deal) {
  const value = Number(deal.value) || 0
  // La BD guarda 0 por defecto. En una etapa abierta significa "nadie la estimó".
  const estimated = !(deal.probability > 0)
  const probability = estimated ? getStage(deal.stage)?.probability ?? 0 : deal.probability
  const weighted = value * probability / 100
  const adjusted = weighted * (1 - RISK_WEIGHT * (deal.ai_risk_score ?? 0) / 100)
  return { value, probability, estimated, weighted, adjusted }
}

const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`

const emptyBucket = (key, label) => ({ key, label, count: 0, value: 0, weighted: 0, adjusted: 0 })

/**
 * Señales de que un negocio necesita atención, de la más a la menos urgente.
 * Cada una dice qué hacer, para que la lista sirva como plan del día.
 */
export function findAlerts(deal, now) {
  const alerts = []
  if (isPastDue(deal.expected_close, now)) {
    alerts.push({ id: 'overdue', label: 'Cierre vencido', variant: 'danger', action: 'Confirma una nueva fecha con el cliente.' })
  }
  if (deal.ai_risk_score >= HIGH_RISK_SCORE) {
    alerts.push({ id: 'risk', label: `Riesgo ${deal.ai_risk_score}`, variant: 'danger', action: deal.ai_risk_factors || 'Revisa los factores de riesgo.' })
  }
  const lastTouch = parseDate(deal.updated_at)
  const idleDays = lastTouch ? Math.floor((now - lastTouch) / DAY) : 0
  if (idleDays >= STALE_DAYS) {
    alerts.push({ id: 'stale', label: `${idleDays} días sin cambios`, variant: 'warning', action: 'Retoma el contacto o descártalo.' })
  }
  if (!parseDate(deal.expected_close)) {
    alerts.push({ id: 'no_date', label: 'Sin fecha de cierre', variant: 'warning', action: 'Define una fecha para incluirlo en un mes.' })
  }
  if (valueDeal(deal).estimated) {
    alerts.push({ id: 'estimated', label: 'Probabilidad sin definir', variant: 'default', action: 'Se usa la sugerida por la etapa; ajústala.' })
  }
  return alerts
}

/**
 * Arma el pronóstico del pipeline abierto.
 * @param {object[]} deals negocios (se ignoran los cerrados)
 * @param {{ now?: Date, months?: number }} [options] meses a mostrar, incluido el actual
 */
export function buildForecast(deals, { now = new Date(), months = 4 } = {}) {
  const calendar = Array.from({ length: months }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() + index, 1)
    const label = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' }).format(date)
    return emptyBucket(monthKey(date), label.charAt(0).toUpperCase() + label.slice(1))
  })
  // Los vencidos van aparte: sumarlos al mes actual lo inflaría con cierres que ya no ocurrieron.
  const overdue = emptyBucket('overdue', 'Cierre vencido')
  const later = emptyBucket('later', 'Más adelante')
  const undated = emptyBucket('undated', 'Sin fecha')
  const totals = emptyBucket('total', 'Total')
  const attention = []

  for (const deal of deals) {
    if (!OPEN_STAGES.includes(deal.stage)) continue
    const amounts = valueDeal(deal)
    const closeDate = parseDate(deal.expected_close)
    const bucket = !closeDate ? undated
      : isPastDue(deal.expected_close, now) ? overdue
      : calendar.find((month) => month.key === monthKey(closeDate)) ?? later

    for (const target of [bucket, totals]) {
      target.count++
      target.value += amounts.value
      target.weighted += amounts.weighted
      target.adjusted += amounts.adjusted
    }

    const alerts = findAlerts(deal, now)
    if (alerts.length) attention.push({ deal, alerts, ...amounts })
  }

  const severity = ({ alerts }) => alerts.some((alert) => alert.variant === 'danger') ? 0 : alerts.some((alert) => alert.variant === 'warning') ? 1 : 2
  attention.sort((a, b) => severity(a) - severity(b) || b.value - a.value)

  return {
    buckets: [overdue, ...calendar, later, undated].filter((bucket) => bucket.count > 0 || calendar.includes(bucket)),
    totals,
    attention
  }
}
