import { supabase } from '../lib/supabase'

export const SalesService = {
  async getWonDeals() {
    return await supabase
      .from('deals')
      .select('*, leads(full_name), profiles(full_name)')
      .eq('stage', 'ganado')
      .order('stage_updated_at', { ascending: false })
  },

  /** Negocios que llegaron a un resultado. Los abiertos todavía no son ni éxito ni fracaso. */
  async getClosedDealsCount() {
    return await supabase
      .from('deals')
      .select('*', { count: 'exact', head: true })
      .in('stage', ['ganado', 'perdido'])
  }
}
