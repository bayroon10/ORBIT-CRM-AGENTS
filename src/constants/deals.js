// Etapas del pipeline, en orden. Alineadas con deals.stage en la BD.
// `probability` es el valor sugerido al entrar a la etapa: un punto de partida
// editable, no una estadística histórica del equipo.
export const DEAL_STAGES = [
  { id: 'prospecto',  title: 'Prospecto',  probability: 10,  variant: 'primary' },
  { id: 'cotizado',   title: 'Cotizado',   probability: 40,  variant: 'warning' },
  { id: 'negociando', title: 'Negociando', probability: 70,  variant: 'danger' },
  { id: 'ganado',     title: 'Ganado',     probability: 100, variant: 'success' },
  { id: 'perdido',    title: 'Perdido',    probability: 0,   variant: 'danger' }
]

export const OPEN_STAGES = ['prospecto', 'cotizado', 'negociando']

export const getStage = (id) => DEAL_STAGES.find((stage) => stage.id === id)

/** Mismo umbral que usa sub_weekly_summary en n8n para "alto riesgo". */
export const HIGH_RISK_SCORE = 65
