import { ref } from 'vue'
import { supabase } from '../lib/supabase'

const HOT_SCORE = 70
const VISIBLE_MS = 5000
/** Un análisis más viejo que esto ya no es novedad (p. ej. editar el teléfono de un lead Hot). */
const FRESH_MS = 2 * 60 * 1000

// Estado global para las alertas
const alerts = ref([])
let channel = null

/**
 * El agente califica DESPUÉS de que el lead existe, así que la señal es un UPDATE.
 * Escuchar solo INSERT dejaba fuera el caso normal. Devuelve la alerta o null.
 */
export function toHotLeadAlert(lead, now = Date.now()) {
  if (!(lead.ai_score >= HOT_SCORE) || !lead.ai_analyzed_at) return null
  if (now - new Date(lead.ai_analyzed_at).getTime() > FRESH_MS) return null
  return {
    id: `${lead.id}:${lead.ai_analyzed_at}`,
    leadId: lead.id,
    name: lead.full_name,
    score: lead.ai_score,
    message: 'Prospecto de alta prioridad evaluado por IA'
  }
}

export function useRealtimeAlerts() {
  const removeAlert = (id) => {
    alerts.value = alerts.value.filter((alert) => alert.id !== id)
  }

  const onLeadChange = (payload) => {
    const alert = toHotLeadAlert(payload.new)
    if (!alert || alerts.value.some(({ id }) => id === alert.id)) return
    alerts.value.push(alert)
    setTimeout(() => removeAlert(alert.id), VISIBLE_MS)
  }

  const initRealtime = () => {
    if (channel) return // Ya inicializado
    // Sin filtro por usuario: Realtime aplica las políticas RLS de `leads`, de modo que
    // cada quien recibe solo lo que puede leer.
    channel = supabase.channel('realtime_leads')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'leads' }, onLeadChange)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'leads' }, onLeadChange)
      .subscribe()
  }

  const cleanupRealtime = () => {
    if (channel) {
      supabase.removeChannel(channel)
      channel = null
    }
  }

  return { alerts, initRealtime, cleanupRealtime, removeAlert }
}
