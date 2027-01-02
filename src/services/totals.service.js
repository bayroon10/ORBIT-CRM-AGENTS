import { supabase } from '../lib/supabase'

export const TotalsService = {
  /**
   * Totales que puede ver el usuario, calculados en la base (vista `crm_totals`).
   * No se suman filas aquí: Supabase entrega 1.000 por consulta y el resto se perdería
   * sin aviso.
   */
  async getTotals() {
    return supabase.from('crm_totals').select('*').single()
  }
}
