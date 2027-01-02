import { supabase } from '../lib/supabase'

export const SalesService = {
  /** Ventas más recientes, para la tabla. Los totales salen de TotalsService. */
  async getWonDeals() {
    return await supabase
      .from('deals')
      .select('*, leads(full_name), profiles(full_name)')
      .eq('stage', 'ganado')
      .order('stage_updated_at', { ascending: false })
  }
}
