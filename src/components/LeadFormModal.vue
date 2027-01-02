<template>
  <OrbitModal :model-value="modelValue" :title="lead ? 'Editar Lead' : 'Nuevo Lead'" @update:model-value="$emit('update:modelValue', $event)">
    <form id="lead-form" class="space-y-4" @submit.prevent="submit">
      <div v-if="formError" class="bg-danger-bg text-danger p-3 rounded-lg text-sm border border-danger/20" role="alert">
        {{ formError }}
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-50 mb-1" for="lead-name">Nombre completo *</label>
        <input id="lead-name" v-model="form.full_name" type="text" required placeholder="Nombre completo" :class="FIELD" />
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-slate-50 mb-1" for="lead-email">Email</label>
          <input id="lead-email" v-model="form.email" type="email" placeholder="correo@empresa.com" :class="FIELD" />
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-50 mb-1" for="lead-phone">Teléfono</label>
          <input id="lead-phone" v-model="form.phone" type="text" placeholder="+56 9 xxxx xxxx" :class="FIELD" />
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-50 mb-1" for="lead-status">Estado</label>
          <select id="lead-status" v-model="form.status" :class="FIELD">
            <option value="nuevo">Nuevo</option>
            <option value="contactado">Contactado</option>
            <option value="calificado">Calificado</option>
          </select>
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-50 mb-1" for="lead-source">Fuente</label>
          <input id="lead-source" v-model="form.source" type="text" placeholder="Ej. LinkedIn, Web, Referido" :class="FIELD" />
        </div>
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-50 mb-1" for="lead-company">Empresa</label>
        <select id="lead-company" v-model="form.company_id" :disabled="companiesLoading" :class="FIELD">
          <option value="">{{ companiesLoading ? 'Cargando empresas...' : 'Sin empresa (Opcional)' }}</option>
          <option v-for="company in companies" :key="company.id" :value="company.id">{{ company.name }}</option>
        </select>
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-50 mb-1" for="lead-notes">Notas</label>
        <textarea id="lead-notes" v-model="form.notes" rows="3" placeholder="Información adicional del lead..." :class="FIELD"></textarea>
      </div>
    </form>

    <template #footer>
      <div class="flex justify-end gap-3">
        <BaseButton variant="secondary" @click="$emit('update:modelValue', false)">Cancelar</BaseButton>
        <BaseButton type="submit" form="lead-form" :loading="saving">{{ saving ? 'Guardando...' : 'Guardar' }}</BaseButton>
      </div>
    </template>
  </OrbitModal>
</template>

<script setup>
import { reactive, ref, watch } from 'vue'
import { CompaniesService } from '../services/companies.service'
import { LeadsService } from '../services/leads.service'
import BaseButton from './BaseButton.vue'
import OrbitModal from './OrbitModal.vue'

const FIELD = 'w-full border border-white/20 rounded-lg px-3 py-2 text-sm bg-slate-900/50 text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all disabled:opacity-50 disabled:cursor-not-allowed'

const props = defineProps({
  modelValue: { type: Boolean, required: true },
  /** Prospecto a editar. Sin él, el formulario crea uno nuevo. */
  lead: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'saved'])

const form = reactive({})
const saving = ref(false)
const formError = ref(null)
const companies = ref([])
const companiesLoading = ref(false)

const loadCompanies = async () => {
  companiesLoading.value = true
  try {
    const { data, error } = await CompaniesService.getCompanies()
    if (error) throw error
    companies.value = data || []
  } catch (err) {
    console.error('Error al cargar empresas para el formulario:', err)
    companies.value = [] // No es fatal: se puede guardar sin tocar la empresa.
  } finally {
    // La empresa vinculada puede ser de otra persona y no venir en la lista (RLS), o la
    // carga puede fallar. Se agrega igual para que guardar no borre el vínculo.
    const { lead } = props
    if (lead?.company_id && !companies.value.some((row) => row.id === lead.company_id)) {
      companies.value = [{ id: lead.company_id, name: lead.companies?.name || 'Empresa privada' }, ...companies.value]
    }
    companiesLoading.value = false
  }
}

watch(() => props.modelValue, (open) => {
  if (!open) return
  const { lead } = props
  Object.assign(form, {
    full_name: lead?.full_name ?? '',
    email: lead?.email ?? '',
    phone: lead?.phone ?? '',
    status: lead?.status ?? 'nuevo',
    source: lead?.source ?? '',
    company_id: lead?.company_id ?? '',
    notes: lead?.notes ?? ''
  })
  formError.value = null
  loadCompanies()
}, { immediate: true })

const submit = async () => {
  if (!form.full_name.trim()) {
    formError.value = 'El nombre es obligatorio.'
    return
  }
  saving.value = true
  formError.value = null
  try {
    const optional = (value) => value.trim() || null
    const payload = {
      full_name: form.full_name.trim(),
      email: optional(form.email),
      phone: optional(form.phone),
      status: form.status,
      source: optional(form.source),
      company_id: form.company_id || null,
      notes: optional(form.notes)
    }
    const { error } = props.lead
      ? await LeadsService.updateLead(props.lead.id, payload)
      : await LeadsService.createLead(payload)
    if (error) throw error
    emit('update:modelValue', false)
    emit('saved')
  } catch (err) {
    console.error('Error al guardar el lead:', err)
    formError.value = 'No se pudo guardar el prospecto. ' + (err.message || '')
  } finally {
    saving.value = false
  }
}
</script>
