import { supabase } from '../lib/supabase'
import { AuthService } from './auth.service'
import { AutomationsService } from './automations.service'
import { TotalsService } from './totals.service'

export const DashboardService = {
  /**
   * Obtiene el rol del usuario autenticado.
   * Fuente única: profiles.role (T-SEC-03).
   */
  async getUserRole() {
    return AuthService.getUserRole()
  },

  /**
   * Obtiene todas las métricas del dashboard de forma concurrente para maximizar el rendimiento.
   */
  async getDashboardMetrics() {
    const responses = await Promise.all([
      TotalsService.getTotals(),
      supabase.from('leads')
        .select('id, full_name, ai_score, ai_category')
        .not('ai_score', 'is', null)
        .order('ai_score', { ascending: false })
        .limit(3),
      supabase.from('activities')
        .select('id, type, description, created_at, leads(full_name)')
        .order('created_at', { ascending: false })
        .limit(5),
      AutomationsService.getAutomations()
    ])
    const failed = responses.find(({ error }) => error)
    if (failed) throw failed.error
    const [totals, topAiLeads, activities, agents] = responses.map(({ data }) => data)

    return {
      stats: {
        nuevosLeads: totals.leads_new,
        negociosActivos: totals.deals_open,
        cotizacionesEnviadas: totals.quotes_sent,
        ventasCerradas: totals.deals_won_value
      },
      agentStats: {
        total: totals.leads_total,
        analyzed: totals.leads_analyzed,
        pending: totals.leads_total - totals.leads_analyzed,
        avgScore: totals.leads_avg_score,
        hot: totals.leads_hot,
        warm: totals.leads_warm,
        cold: totals.leads_cold
      },
      topAiLeads,
      activities,
      agents
    }
  }
}
