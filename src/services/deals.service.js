import { supabase } from '../lib/supabase'
import { getStage, OPEN_STAGES } from '../constants/deals'

export const DealsService = {
  /**
   * Obtiene todos los negocios para el pipeline.
   * Utiliza el delimitador explícito !company_id para evitar PGRST201.
   */
  async getDeals() {
    return supabase
      .from('deals')
      .select(`
        id,
        title,
        value,
        stage,
        probability,
        expected_close,
        stalled,
        ai_risk_score,
        ai_risk_factors,
        ai_analyzed_at,
        created_at,
        lead_id,
        company_id,
        leads(full_name),
        companies!company_id(name)
      `)
      .order('updated_at', { ascending: false })
  },

  /**
   * Crea un nuevo negocio.
   */
  async createDeal(dealData) {
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      throw new Error('Sesión no válida.')
    }

    const payload = {
      ...dealData,
      owner_id: user.id
    }

    return supabase
      .from('deals')
      .insert(payload)
  },

  /**
   * Obtiene el detalle de un negocio específico por ID.
   * Utiliza el delimitador explícito !company_id para evitar PGRST201.
   */
  async getDealById(id) {
    return supabase
      .from('deals')
      .select('id, title, value, stage, probability, expected_close, stalled, ai_risk_score, ai_risk_factors, ai_analyzed_at, created_at, updated_at, lead_id, company_id, leads(full_name), companies!company_id(name)')
      .eq('id', id)
      .single()
  },

  /**
   * Obtiene las actividades recientes de un negocio.
   */
  async getDealActivities(dealId) {
    return supabase
      .from('activities')
      .select('id, type, description, created_at')
      .eq('deal_id', dealId)
      .order('created_at', { ascending: false })
      .limit(20)
  },

  /**
   * Obtiene las tareas asociadas a un negocio.
   */
  async getDealTasks(dealId) {
    return supabase
      .from('tasks')
      .select('id, title, status, due_date')
      .eq('deal_id', dealId)
      .order('due_date', { ascending: true })
  },

  /**
   * Actualiza un negocio. Con select().single(), si RLS no deja tocar la fila se recibe
   * un error; sin eso, PostgREST responde éxito aunque no haya cambiado nada.
   */
  async updateDeal(id, payload) {
    return supabase.from('deals').update(payload).eq('id', id).select('id').single()
  },

  /**
   * Cambia la etapa desde el kanban. Al cerrar o reabrir también ajusta la probabilidad:
   * un negocio reabierto con 100 % inflaría el pronóstico.
   */
  async updateDealStage(id, newStage, previousStage) {
    const payload = { stage: newStage }
    if (!OPEN_STAGES.includes(newStage) || !OPEN_STAGES.includes(previousStage)) {
      payload.probability = getStage(newStage).probability
    }
    return this.updateDeal(id, payload)
  },

  /**
   * Contactos y empresas para el formulario de negocio.
   */
  async getDealFormOptions() {
    const [leads, companies] = await Promise.all([
      supabase.from('leads').select('id, full_name').order('full_name', { ascending: true }),
      supabase.from('companies').select('id, name').order('name', { ascending: true })
    ])
    if (leads.error) throw leads.error
    if (companies.error) throw companies.error
    return { leads: leads.data || [], companies: companies.data || [] }
  },

  /**
   * Negocios abiertos con lo necesario para el pronóstico, y lo ganado desde `since`.
   */
  async getForecastData(since) {
    const [open, won] = await Promise.all([
      supabase
        .from('deals')
        .select('id, title, value, stage, probability, expected_close, updated_at, ai_risk_score, ai_risk_factors, owner_id, companies!company_id(name), profiles(full_name)')
        .in('stage', OPEN_STAGES),
      supabase
        .from('deals')
        .select('value, owner_id')
        .eq('stage', 'ganado')
        .gte('stage_updated_at', since)
    ])
    if (open.error) throw open.error
    if (won.error) throw won.error
    return { open: open.data || [], won: won.data || [] }
  }
}
