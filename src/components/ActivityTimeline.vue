<template>
  <BaseCard>
    <div class="flex justify-between items-center mb-4">
      <h2 class="font-semibold text-slate-50 text-lg">Actividad Reciente</h2>
      <BaseBadge>{{ activities.length }}</BaseBadge>
    </div>

    <!-- Registrar -->
    <form class="activity-form mb-4 pb-4 border-b border-white/10 space-y-3" @submit.prevent="submit">
      <div class="flex flex-wrap gap-2" role="group" aria-label="Tipo de actividad">
        <button
          v-for="option in TYPES"
          :key="option.id"
          type="button"
          class="px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors"
          :class="type === option.id ? 'bg-primary/20 text-primary-300 border-primary/30' : 'text-slate-400 border-white/10 hover:text-slate-50 hover:bg-slate-800/50'"
          :aria-pressed="type === option.id"
          @click="type = option.id"
        >
          {{ option.icon }} {{ option.label }}
        </button>
      </div>
      <textarea
        v-model="description"
        rows="2"
        :aria-label="placeholder"
        :placeholder="placeholder"
        class="w-full border border-white/20 rounded-lg px-3 py-2 text-sm bg-slate-900/50 text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
      ></textarea>
      <div class="flex items-center justify-between gap-3">
        <p class="text-xs text-danger" role="alert">{{ formError }}</p>
        <BaseButton type="submit" size="sm" :loading="saving" :disabled="!description.trim()">Registrar</BaseButton>
      </div>
    </form>

    <p v-if="activities.length === 0" class="text-sm text-slate-400 text-center py-4">Sin actividad registrada</p>

    <ul v-else>
      <li v-for="activity in activities" :key="activity.id" class="flex gap-4 py-4 border-b border-white/10 last:border-0">
        <div class="w-8 h-8 rounded-full bg-slate-900/50 border border-white/10 flex items-center justify-center shrink-0 shadow-sm text-sm" aria-hidden="true">
          {{ getActivityIcon(activity.type) }}
        </div>
        <div class="flex-1 min-w-0 pt-1">
          <p class="text-sm text-slate-50 whitespace-pre-line break-words">{{ activity.description }}</p>
          <p class="text-xs text-slate-400 mt-1">{{ formatDateTime(activity.created_at) }}</p>
        </div>
      </li>
    </ul>
  </BaseCard>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ActivitiesService } from '../services/activities.service'
import { formatDateTime } from '../utils/format'
import BaseBadge from './BaseBadge.vue'
import BaseButton from './BaseButton.vue'
import BaseCard from './BaseCard.vue'

const TYPES = [
  { id: 'llamada', label: 'Llamada', icon: '📞', placeholder: '¿Qué se habló en la llamada?' },
  { id: 'nota', label: 'Nota', icon: '📝', placeholder: 'Escribe una nota para el equipo' },
  { id: 'email', label: 'Correo', icon: '✉️', placeholder: '¿Qué se envió o respondió?' },
  { id: 'reunion', label: 'Reunión', icon: '🤝', placeholder: '¿Qué se acordó en la reunión?' }
]

const props = defineProps({
  activities: { type: Array, required: true },
  leadId: { type: String, default: null },
  dealId: { type: String, default: null }
})
const emit = defineEmits(['logged'])

const type = ref('llamada')
const description = ref('')
const saving = ref(false)
const formError = ref('')

const placeholder = computed(() => TYPES.find((option) => option.id === type.value).placeholder)

const submit = async () => {
  if (!description.value.trim() || saving.value) return
  saving.value = true
  formError.value = ''
  try {
    const { data, error } = await ActivitiesService.logActivity({
      type: type.value,
      description: description.value.trim(),
      leadId: props.leadId,
      dealId: props.dealId
    })
    if (error) throw error
    description.value = ''
    emit('logged', data)
  } catch (err) {
    console.error('Error al registrar la actividad:', err)
    formError.value = 'No se pudo registrar. Tu texto sigue aquí, inténtalo de nuevo.'
  } finally {
    saving.value = false
  }
}

const getActivityIcon = (activityType) => {
  const t = (activityType || '').toLowerCase()
  const known = TYPES.find((option) => t.includes(option.id))
  if (known) return known.icon
  if (t.includes('correo')) return '✉️'
  if (t.includes('etapa')) return '🔀'
  if (t.includes('resumen') || t.includes('ai')) return '✨'
  if (t.includes('webhook') || t.includes('sistema') || t.includes('cread')) return '⚙️'
  return '💬'
}
</script>
