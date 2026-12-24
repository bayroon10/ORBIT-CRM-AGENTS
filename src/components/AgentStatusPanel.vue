<template>
  <BaseCard class="mb-8">
    <h3 class="text-lg font-bold text-slate-50 flex items-center gap-2 mb-4">
      <svg class="w-5 h-5 text-primary-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
      Centro de Agentes de IA
    </h3>

    <p v-if="agents.length === 0" class="text-sm text-slate-400">
      No hay agentes registrados en la tabla de automatizaciones.
    </p>

    <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      <div v-for="agent in agents" :key="agent.id" class="agent-status bg-slate-800/40 rounded-xl p-4 border border-white/10 flex flex-col">
        <div class="flex items-start justify-between gap-3 mb-2">
          <div class="min-w-0">
            <h4 class="font-semibold text-slate-50">{{ agent.name }}</h4>
            <p class="text-xs text-slate-400">{{ agent.description }}</p>
          </div>
          <BaseBadge :variant="agent.is_active ? 'success' : 'default'" class="shrink-0">
            {{ agent.is_active ? 'Activo' : 'Inactivo' }}
          </BaseBadge>
        </div>
        <div class="mt-auto pt-3 flex items-center justify-between gap-3 text-xs border-t border-white/10">
          <span class="text-slate-500">Última ejecución:</span>
          <span class="font-medium" :class="hasFailed(agent) ? 'text-danger' : 'text-slate-50'">
            {{ formatDateTime(agent.last_run_at, { fallback: 'Sin registros', dateStyle: 'short' }) }}{{ hasFailed(agent) ? ' · falló' : '' }}
          </span>
        </div>
      </div>
    </div>
  </BaseCard>
</template>

<script setup>
import { formatDateTime } from '../utils/format'
import BaseBadge from './BaseBadge.vue'
import BaseCard from './BaseCard.vue'

defineProps({
  /** Filas de la tabla `automations`. */
  agents: { type: Array, default: () => [] }
})

const hasFailed = (agent) => ['failed', 'error'].includes(agent.last_run_status)
</script>
