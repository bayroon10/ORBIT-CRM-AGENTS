import { supabase } from '../lib/supabase'
import { AuthService } from './auth.service'

export const ActivitiesService = {
  /**
   * Registra una actividad a nombre del usuario de la sesión. `created_by` lo exige la
   * política RLS: nadie puede escribir en la bitácora a nombre de otra persona.
   */
  async logActivity({ type, description, leadId = null, dealId = null }) {
    const user = await AuthService.getCurrentUser()
    if (!user) throw new Error('Sesión no válida.')
    return supabase
      .from('activities')
      .insert({ type, description, lead_id: leadId, deal_id: dealId, created_by: user.id })
      .select('id, type, description, created_at')
      .single()
  }
}
