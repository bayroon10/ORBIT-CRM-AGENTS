import { supabase } from '../lib/supabase'

export const AutomationsService = {
  /**
   * Agentes registrados y su última ejecución. `last_run_*` lo mantiene un trigger
   * sobre automation_logs, así que refleja lo que n8n registró de verdad.
   */
  async getAutomations() {
    return supabase
      .from('automations')
      .select('id, name, description, is_active, config, last_run_at, last_run_status, created_at')
      .order('created_at', { ascending: true })
  },

  async setActive(id, isActive) {
    return supabase.from('automations').update({ is_active: isActive }).eq('id', id).select('id').single()
  },

  async getLogs(automationId) {
    return supabase
      .from('automation_logs')
      .select('id, status, payload, created_at')
      .eq('automation_id', automationId)
      .order('created_at', { ascending: false })
      .limit(50)
  }
}
