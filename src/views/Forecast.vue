<template>
  <div class="flex flex-col">
    <!-- ── Hero Header ── -->
    <div class="relative overflow-hidden rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-8 py-10 mb-8 border border-white/10 shadow-2xl shrink-0">
      <div class="absolute inset-0 opacity-10" style="background-image: radial-gradient(circle, #818cf8 1px, transparent 1px); background-size: 24px 24px;"></div>
      <div class="absolute -top-16 -right-16 w-64 h-64 rounded-full opacity-15" style="background: radial-gradient(circle, #6366f1, transparent 70%);"></div>
      <div class="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2 mb-3">
            <BaseBadge variant="primary">Pipeline</BaseBadge>
          </div>
          <h1 class="text-3xl font-bold text-slate-50 mb-2 tracking-tight">Pronóstico</h1>
          <p class="text-slate-400 text-sm">Cuánto es razonable esperar de los negocios abiertos, y cuáles mirar hoy.</p>
        </div>
        <div v-if="owners.length > 1">
          <label class="sr-only" for="forecast-owner">Vendedor</label>
          <select
            id="forecast-owner"
            v-model="ownerId"
            class="border border-white/20 rounded-lg px-3 py-2 text-sm bg-slate-900/50 text-slate-50 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
          >
            <option value="">Todo el equipo</option>
            <option v-for="owner in owners" :key="owner.id" :value="owner.id">{{ owner.name }}</option>
          </select>
        </div>
      </div>
    </div>

    <!-- ── Loading State ── -->
    <div v-if="loading" class="py-16 flex flex-col items-center justify-center space-y-4">
      <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      <p class="text-sm text-text-secondary">Calculando pronóstico...</p>
    </div>

    <!-- ── Error State ── -->
    <div v-else-if="error" class="mb-6 bg-danger-bg text-danger p-4 rounded-lg text-sm border border-danger/20 flex items-center justify-between gap-4" role="alert">
      <span>{{ error }}</span>
      <BaseButton variant="danger" size="sm" @click="fetchForecast">Reintentar</BaseButton>
    </div>

    <!-- ── Empty State ── -->
    <OrbitEmptyState
      v-else-if="deals.length === 0"
      title="No hay negocios abiertos"
      description="Crea un negocio con valor, probabilidad y fecha de cierre para ver tu pronóstico."
    >
      <template #action>
        <BaseButton @click="router.push('/deals')">Ir a Negocios</BaseButton>
      </template>
    </OrbitEmptyState>

    <!-- ── Data State ── -->
    <template v-else>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
        <OrbitMetricCard title="Pipeline abierto" :value="forecast.totals.value" :format="formatCurrency" icon="briefcase" />
        <OrbitMetricCard title="Ponderado" :value="forecast.totals.weighted" :format="formatCurrency" icon="chart" />
        <OrbitMetricCard title="Ajustado por riesgo IA" :value="forecast.totals.adjusted" :format="formatCurrency" icon="chart" />
        <OrbitMetricCard title="Ganado este mes" :value="wonThisMonth" :format="formatCurrency" icon="document" />
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-5 gap-6 pb-8">
        <!-- Por mes de cierre -->
        <BaseCard class="lg:col-span-3">
          <h2 class="font-semibold text-slate-50 text-lg">Por fecha de cierre</h2>
          <div class="flex flex-wrap items-center gap-x-5 gap-y-1 mt-1 mb-5 text-xs text-slate-400">
            <span class="inline-flex items-center gap-1.5"><span class="w-3 h-2 rounded-sm bg-primary"></span>Ajustado por riesgo</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-3 h-2 rounded-sm bg-primary/30"></span>Valor total</span>
          </div>

          <ul class="space-y-5">
            <li v-for="bucket in forecast.buckets" :key="bucket.key" class="forecast-bucket" :title="describeBucket(bucket)">
              <div class="flex items-baseline justify-between gap-3 mb-1.5">
                <span class="text-sm font-medium" :class="bucket.key === 'overdue' ? 'text-danger' : 'text-slate-50'">
                  {{ bucket.label }}
                  <span class="text-xs font-normal text-slate-400">· {{ countDeals(bucket.count) }}</span>
                </span>
                <span class="text-sm text-slate-400 whitespace-nowrap">
                  <span class="font-semibold text-slate-50">{{ formatCurrency(bucket.adjusted) }}</span>
                  de {{ formatCurrency(bucket.value) }}
                </span>
              </div>
              <div class="relative h-2.5 rounded-sm bg-slate-900/50 overflow-hidden" aria-hidden="true">
                <div class="absolute inset-y-0 left-0 rounded-r-sm bg-primary/30 transition-all duration-500" :style="{ width: barWidth(bucket.value) }"></div>
                <div class="absolute inset-y-0 left-0 rounded-r-sm bg-primary transition-all duration-500" :style="{ width: barWidth(bucket.adjusted) }"></div>
              </div>
            </li>
          </ul>

          <details class="mt-6 pt-4 border-t border-white/10 text-sm text-slate-400">
            <summary class="cursor-pointer font-medium text-slate-300 hover:text-slate-50">Cómo se calcula</summary>
            <div class="mt-3 space-y-2 leading-relaxed">
              <p><span class="text-slate-50 font-medium">Ponderado</span> = valor × probabilidad de cierre.</p>
              <p>
                <span class="text-slate-50 font-medium">Ajustado</span> = ponderado × (1 − {{ RISK_WEIGHT * 100 }} % del riesgo). El riesgo pesa la mitad porque
                parte de él ya está en la probabilidad. Un negocio sin analizar no se ajusta.
              </p>
              <p>Si nadie definió la probabilidad, se usa la sugerida por la etapa y el negocio aparece marcado.</p>
            </div>
          </details>
        </BaseCard>

        <!-- Requieren atención -->
        <BaseCard :padded="false" class="lg:col-span-2 h-fit">
          <div class="flex items-center justify-between px-5 py-4 border-b border-white/10">
            <h2 class="font-semibold text-slate-50 text-lg">Requieren atención</h2>
            <BaseBadge>{{ forecast.attention.length }}</BaseBadge>
          </div>

          <p v-if="forecast.attention.length === 0" class="px-5 py-8 text-sm text-slate-400 text-center">
            Todos los negocios abiertos tienen fecha vigente, actividad reciente y riesgo bajo.
          </p>

          <ul v-else class="divide-y divide-white/10">
            <li v-for="item in forecast.attention" :key="item.deal.id" class="attention-item">
              <router-link :to="{ name: 'DealDetail', params: { id: item.deal.id } }" class="block px-5 py-4 hover:bg-slate-800/50 transition-colors group">
                <div class="flex items-start justify-between gap-3">
                  <p class="text-sm font-medium text-slate-50 group-hover:text-primary-300 transition-colors">{{ item.deal.title }}</p>
                  <span class="text-sm font-semibold text-slate-50 whitespace-nowrap">{{ formatCurrency(item.value) }}</span>
                </div>
                <div class="flex flex-wrap gap-1.5 mt-2">
                  <BaseBadge v-for="alert in item.alerts" :key="alert.id" :variant="alert.variant">{{ alert.label }}</BaseBadge>
                </div>
                <p class="text-xs text-slate-400 mt-2">{{ item.alerts[0].action }}</p>
              </router-link>
            </li>
          </ul>
        </BaseCard>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { DealsService } from '../services/deals.service'
import { formatCurrency } from '../utils/format'
import { buildForecast, RISK_WEIGHT } from '../utils/forecast'
import BaseBadge from '../components/BaseBadge.vue'
import BaseButton from '../components/BaseButton.vue'
import BaseCard from '../components/BaseCard.vue'
import OrbitEmptyState from '../components/OrbitEmptyState.vue'
import OrbitMetricCard from '../components/OrbitMetricCard.vue'

const router = useRouter()

const loading = ref(true)
const error = ref(null)
const deals = ref([])
const wonDeals = ref([])
const ownerId = ref('')

// RLS decide qué llega: un vendedor recibe solo lo suyo y el filtro no aparece.
const owners = computed(() => {
  const byId = new Map()
  for (const deal of deals.value) {
    if (deal.owner_id) byId.set(deal.owner_id, deal.profiles?.full_name || 'Sin nombre')
  }
  return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
})

const ofOwner = (rows) => ownerId.value ? rows.filter((row) => row.owner_id === ownerId.value) : rows

const forecast = computed(() => buildForecast(ofOwner(deals.value)))
const wonThisMonth = computed(() => ofOwner(wonDeals.value).reduce((sum, deal) => sum + (Number(deal.value) || 0), 0))

// Todas las barras comparten escala: la del tramo con más valor.
const maxValue = computed(() => Math.max(1, ...forecast.value.buckets.map((bucket) => bucket.value)))
const barWidth = (amount) => `${(amount / maxValue.value) * 100}%`

const countDeals = (count) => `${count} ${count === 1 ? 'negocio' : 'negocios'}`
const describeBucket = (bucket) =>
  `${bucket.label}: ${formatCurrency(bucket.value)} en total, ${formatCurrency(bucket.weighted)} ponderado, ${formatCurrency(bucket.adjusted)} ajustado por riesgo`

const fetchForecast = async () => {
  loading.value = true
  error.value = null
  try {
    const today = new Date()
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1).toISOString()
    const { open, won } = await DealsService.getForecastData(monthStart)
    deals.value = open
    wonDeals.value = won
  } catch (err) {
    console.error('Error al calcular el pronóstico:', err)
    error.value = 'No se pudo calcular el pronóstico.'
  } finally {
    loading.value = false
  }
}

onMounted(fetchForecast)
</script>
