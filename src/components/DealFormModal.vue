<template>
  <OrbitModal :model-value="modelValue" :title="deal ? 'Editar Negocio' : 'Nuevo Negocio'" @update:model-value="$emit('update:modelValue', $event)">
    <form id="deal-form" class="space-y-4" @submit.prevent="submit">
      <div v-if="formError" class="bg-danger-bg text-danger p-3 rounded-lg text-sm border border-danger/20" role="alert">
        {{ formError }}
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-50 mb-1" for="deal-title">Nombre del negocio *</label>
        <input id="deal-title" v-model="form.title" type="text" required placeholder="Nombre del negocio" :class="FIELD" />
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-slate-50 mb-1" for="deal-value">Valor ($)</label>
          <input id="deal-value" v-model="form.value" type="number" min="0" placeholder="0" :class="FIELD" />
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-50 mb-1" for="deal-close">Cierre esperado</label>
          <input id="deal-close" v-model="form.expected_close" type="date" :class="FIELD" />
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-50 mb-1" for="deal-stage">Etapa</label>
          <select id="deal-stage" v-model="form.stage" :class="FIELD" @change="suggestProbability">
            <option v-for="stage in DEAL_STAGES" :key="stage.id" :value="stage.id">{{ stage.title }}</option>
          </select>
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-50 mb-1" for="deal-probability">Probabilidad (%)</label>
          <input
            id="deal-probability"
            v-model="form.probability"
            type="number" min="0" max="100"
            :disabled="isClosed"
            :class="FIELD"
            @input="probabilityTouched = true"
          />
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-50 mb-1" for="deal-lead">Contacto</label>
          <select id="deal-lead" v-model="form.lead_id" :disabled="optionsLoading" :class="FIELD">
            <option value="">Sin contacto</option>
            <option v-for="lead in leads" :key="lead.id" :value="lead.id">{{ lead.full_name }}</option>
          </select>
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-50 mb-1" for="deal-company">Empresa</label>
          <select id="deal-company" v-model="form.company_id" :disabled="optionsLoading" :class="FIELD">
            <option value="">Sin empresa</option>
            <option v-for="company in companies" :key="company.id" :value="company.id">{{ company.name }}</option>
          </select>
        </div>
      </div>
    </form>

    <template #footer>
      <div class="flex justify-end gap-3">
        <BaseButton variant="secondary" @click="$emit('update:modelValue', false)">Cancelar</BaseButton>
        <BaseButton type="submit" form="deal-form" :loading="saving">{{ saving ? 'Guardando...' : 'Guardar' }}</BaseButton>
      </div>
    </template>
  </OrbitModal>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { DealsService } from '../services/deals.service'
import { DEAL_STAGES, getStage, OPEN_STAGES } from '../constants/deals'
import BaseButton from './BaseButton.vue'
import OrbitModal from './OrbitModal.vue'

const FIELD = 'w-full border border-white/20 rounded-lg px-3 py-2 text-sm bg-slate-900/50 text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all disabled:opacity-50 disabled:cursor-not-allowed'

const props = defineProps({
  modelValue: { type: Boolean, required: true },
  /** Negocio a editar. Sin él, el formulario crea uno nuevo. */
  deal: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'saved'])

const form = reactive({})
const formError = ref(null)
const saving = ref(false)
const probabilityTouched = ref(false)

const leads = ref([])
const companies = ref([])
const optionsLoading = ref(false)

const isClosed = computed(() => !OPEN_STAGES.includes(form.stage))

const suggestProbability = () => {
  // Una probabilidad escrita a mano se respeta, salvo que el negocio se cierre.
  if (isClosed.value || !probabilityTouched.value) form.probability = getStage(form.stage).probability
}

const loadOptions = async () => {
  optionsLoading.value = true
  try {
    const { leads: leadRows, companies: companyRows } = await DealsService.getDealFormOptions()
    leads.value = leadRows
    companies.value = companyRows
    // RLS puede ocultar el contacto o la empresa ya vinculados (son de otra persona).
    // Se agregan igual: si faltaran en la lista, guardar borraría el vínculo sin avisar.
    const { deal } = props
    if (deal?.lead_id && !leadRows.some((row) => row.id === deal.lead_id)) {
      leads.value = [{ id: deal.lead_id, full_name: deal.leads?.full_name || 'Contacto privado' }, ...leadRows]
    }
    if (deal?.company_id && !companyRows.some((row) => row.id === deal.company_id)) {
      companies.value = [{ id: deal.company_id, name: deal.companies?.name || 'Empresa privada' }, ...companyRows]
    }
  } catch (err) {
    console.error('Error al cargar contactos y empresas:', err)
    formError.value = 'No se pudieron cargar los contactos y empresas.'
  } finally {
    optionsLoading.value = false
  }
}

watch(() => props.modelValue, (open) => {
  if (!open) return
  const { deal } = props
  const stage = deal?.stage || 'prospecto'
  Object.assign(form, {
    title: deal?.title ?? '',
    value: deal?.value ?? 0,
    stage,
    probability: deal?.probability || getStage(stage)?.probability,
    expected_close: deal?.expected_close ?? '',
    lead_id: deal?.lead_id ?? '',
    company_id: deal?.company_id ?? ''
  })
  probabilityTouched.value = Boolean(deal?.probability)
  formError.value = null
  loadOptions()
}, { immediate: true })

const submit = async () => {
  if (!form.title.trim()) {
    formError.value = 'El nombre es obligatorio.'
    return
  }
  const probability = Number(form.probability)
  if (!Number.isInteger(probability) || probability < 0 || probability > 100) {
    formError.value = 'La probabilidad debe ser un número entero entre 0 y 100.'
    return
  }

  saving.value = true
  formError.value = null
  try {
    const payload = {
      title: form.title.trim(),
      value: Number(form.value) || 0,
      stage: form.stage,
      probability,
      expected_close: form.expected_close || null,
      lead_id: form.lead_id || null,
      company_id: form.company_id || null
    }
    const { error } = props.deal
      ? await DealsService.updateDeal(props.deal.id, payload)
      : await DealsService.createDeal(payload)
    if (error) throw error
    emit('update:modelValue', false)
    emit('saved')
  } catch (err) {
    console.error('Error al guardar el negocio:', err)
    formError.value = 'No se pudo guardar el negocio. ' + (err.message || '')
  } finally {
    saving.value = false
  }
}
</script>
