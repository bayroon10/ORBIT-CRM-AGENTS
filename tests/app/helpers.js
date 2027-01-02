import { createApp, nextTick } from 'vue'
import { vi } from 'vitest'

/**
 * Monta la aplicación completa (router, vistas, supabase-js) contra el backend demo.
 * No se simula ningún módulo: es lo que corre en `npm run demo`, sin el navegador.
 */
export async function mountApp() {
  vi.stubEnv('VITE_DEMO_MODE', 'true')
  const [{ default: App }, { default: router }, { default: animations }, { supabase }] = await Promise.all([
    import('../../src/App.vue'),
    import('../../src/router/index.js'),
    import('../../src/plugins/animations.plugin.js'),
    import('../../src/lib/supabase.js')
  ])
  const root = document.createElement('div')
  document.body.append(root)
  const warnings = []
  const app = createApp(App)
  app.config.warnHandler = (message) => warnings.push(message)
  app.use(animations).use(router).mount(root)
  await router.isReady()
  return { app, router, supabase, warnings }
}

export const text = (selector = 'body') => document.querySelector(selector)?.textContent.replace(/\s+/g, ' ') ?? ''

export const until = (check, timeout = 8000) => vi.waitFor(check, { timeout, interval: 25 })

export const byText = (selector, content) =>
  [...document.querySelectorAll(selector)].find((el) => el.textContent.replace(/\s+/g, ' ').includes(content))

export async function click(target) {
  if (!target) throw new Error('No se encontró el elemento a presionar en: ' + text('main').slice(0, 300))
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  await nextTick()
}

export async function fill(selector, value) {
  const field = document.querySelector(selector)
  if (!field) throw new Error(`No existe ${selector}`)
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
  field.dispatchEvent(new Event('change', { bubbles: true }))
  await nextTick()
}

export async function submit(selector) {
  const form = document.querySelector(selector)
  if (!form) throw new Error(`No existe el formulario ${selector}`)
  form.requestSubmit()
  await nextTick()
}
