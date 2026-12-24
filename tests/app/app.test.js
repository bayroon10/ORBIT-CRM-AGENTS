// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { byText, click, fill, mountApp, text, until } from './helpers.js'

let ctx
const consoleErrors = []

beforeAll(async () => {
  vi.spyOn(console, 'error').mockImplementation((...args) => consoleErrors.push(args.map(String).join(' ')))
  ctx = await mountApp()
})
beforeEach(() => { consoleErrors.length = 0; ctx.warnings.length = 0 })
afterEach(() => {
  expect(consoleErrors, 'console.error').toEqual([])
  expect(ctx.warnings, 'advertencias de Vue').toEqual([])
})

const go = async (path, marker) => {
  // La transición mantiene la vista anterior un momento: hay que esperar a que salga,
  // o la prueba leería datos de la pantalla equivocada.
  const previous = document.querySelector('main > div > *')
  const samePage = ctx.router.currentRoute.value.path === path
  await ctx.router.push(path)
  await until(() => {
    if (!samePage) expect(previous?.isConnected).toBe(false)
    expect(document.querySelectorAll('main .animate-spin')).toHaveLength(0)
    expect(text('main')).toContain(marker)
  })
}

const enterAs = async (name) => {
  if (byText('button', 'Salir')) await click(byText('button', 'Salir'))
  await until(() => expect(byText('button', name)).toBeTruthy())
  await click(byText('button', name))
  await until(() => expect(text('h1')).toBe('Panel de Control'))
}

const expectNoErrors = () => {
  const banners = [...document.querySelectorAll('main .bg-danger-bg')].map((el) => el.textContent.trim())
  expect(banners).toEqual([])
}

describe('vendedor', () => {
  it('entra con un clic y ve sus métricas, no las del equipo', async () => {
    await enterAs('Diego, vendedor')
    // $6.700.000 es lo ganado por Diego; el equipo suma $9.000.000.
    await until(() => expect(text('.metric-card:nth-child(4)')).toContain('$6.700.000'))
    expect(text('aside')).not.toContain('Automatizaciones')
    expect(text('main')).not.toContain('Centro de Agentes de IA')
  })

  it('abre todas sus pantallas sin errores', async () => {
    for (const [path, marker] of [
      ['/leads', 'Rodrigo Paredes'], ['/deals', 'Trazabilidad de bodega'], ['/companies', 'Viña Los Robles'],
      ['/tasks', 'Enviar propuesta final'], ['/quotes', 'COT-'], ['/sales', 'Integración con facturación'],
      ['/activity', 'Rodrigo confirmó'], ['/forecast', 'Por fecha de cierre'],
      ['/leads/20000000-0000-4000-8000-000000000001', 'antes de la vendimia'],
      ['/deals/30000000-0000-4000-8000-000000000001', 'Deal Health'],
      ['/companies/10000000-0000-4000-8000-000000000001', 'Rodrigo Paredes']
    ]) {
      await go(path, marker)
      expectNoErrors()
    }
  })

  it('no ve datos de otra vendedora ni entra a la administración', async () => {
    await go('/deals', 'Trazabilidad de bodega')
    expect(text('main')).not.toContain('Agenda médica en línea')
    await ctx.router.push('/automation-center')
    await until(() => expect(ctx.router.currentRoute.value.name).toBe('Dashboard'))
  })

  it('crea un negocio completo; la probabilidad sigue a la etapa hasta que se edita a mano', async () => {
    await go('/deals', 'Trazabilidad de bodega')
    await click(byText('main button', 'Nuevo Negocio'))
    await until(() => expect(document.querySelectorAll('#deal-company option').length).toBeGreaterThan(1))
    await fill('#deal-title', 'Renovación de licencias')
    await fill('#deal-value', '1500000')
    await fill('#deal-stage', 'cotizado')
    expect(document.querySelector('#deal-probability').value).toBe('40')
    await fill('#deal-probability', '55')
    await fill('#deal-stage', 'negociando')
    expect(document.querySelector('#deal-probability').value).toBe('55')
    await fill('#deal-close', '2027-12-31')
    await fill('#deal-company', '10000000-0000-4000-8000-000000000001')
    document.querySelector('#deal-form').dispatchEvent(new Event('submit', { cancelable: true }))
    await until(() => expect(text('main')).toContain('Renovación de licencias'))

    const { data } = await ctx.supabase.from('deals').select('*, companies!company_id(name)').eq('title', 'Renovación de licencias').single()
    expect(data).toMatchObject({ value: 1500000, stage: 'negociando', probability: 55, expected_close: '2027-12-31', companies: { name: 'Viña Los Robles' } })
  })

  it('editar un negocio conserva sus vínculos y muestra la fecha elegida', async () => {
    const { data } = await ctx.supabase.from('deals').select('id').eq('title', 'Renovación de licencias').single()
    await go(`/deals/${data.id}`, 'Renovación de licencias')
    expect(text('main')).toMatch(/31 dic 2027|31-12-2027/)
    await click(byText('main button', 'Editar'))
    await until(() => expect(document.querySelector('#deal-company').value).toBe('10000000-0000-4000-8000-000000000001'))
    await fill('#deal-stage', 'ganado')
    expect(document.querySelector('#deal-probability').value).toBe('100')
    document.querySelector('#deal-form').dispatchEvent(new Event('submit', { cancelable: true }))
    await until(() => expect(text('main')).toContain('Renovación de licencias: Negociando → Ganado'))
    expect(text('main')).toContain('Viña Los Robles')
  })

  it('editar una tarea no borra su descripción, responsable ni fecha', async () => {
    await go('/tasks', 'Enviar propuesta final')
    const before = (await ctx.supabase.from('tasks').select('*').eq('title', 'Enviar propuesta final').single()).data
    await click(byText('main tbody tr', 'Enviar propuesta final').querySelector('[title="Editar tarea"]'))
    await until(() => expect(document.querySelector('#task-title')?.value).toBe('Enviar propuesta final'))
    expect(document.querySelector('#task-due').value).toBe(before.due_date.slice(0, 10))
    await fill('#task-title', 'Enviar propuesta firmada')
    document.querySelector('#task-title').form.dispatchEvent(new Event('submit', { cancelable: true }))
    await until(() => expect(text('main')).toContain('Enviar propuesta firmada'))
    const { data: after } = await ctx.supabase.from('tasks').select('*').eq('id', before.id).single()
    expect(after).toEqual({ ...before, title: 'Enviar propuesta firmada' })
  })

  it('crea un prospecto, el agente lo califica y aparece el aviso', async () => {
    await go('/leads', 'Rodrigo Paredes')
    await click(byText('main button', 'Nuevo Lead'))
    await until(() => expect(document.querySelector('input[placeholder="Nombre completo"]')).toBeTruthy())
    await fill('input[placeholder="Nombre completo"]', 'Fernanda Castro')
    await fill('input[placeholder="correo@empresa.com"]', 'fernanda@quillay.example')
    await fill('input[placeholder="+56 9 xxxx xxxx"]', '+56 9 5550 2000')
    await fill('input[placeholder="Ej. LinkedIn, Web, Referido"]', 'Referido')
    await click(byText('button', 'Guardar'))
    await until(() => expect(text('main')).toContain('Fernanda Castro'))
    await until(() => expect(text('body')).toContain('Prospecto de alta prioridad evaluado por IA'))
  })
})

describe('administradora', () => {
  it('ve los totales y el estado real de los agentes', async () => {
    await enterAs('Camila, administradora')
    await until(() => expect(document.querySelectorAll('.agent-status')).toHaveLength(3))
    // El resumen semanal está desactivado en los datos: antes el panel decía "Activo" siempre.
    expect(byText('.agent-status', 'Weekly Summary Agent').textContent).toContain('Inactivo')
    expect(byText('.agent-status', 'Deal Risk Agent').textContent).toMatch(/Activo/)
  })

  it('abre las pantallas de administración sin errores', async () => {
    for (const [path, marker] of [
      ['/settings', 'Guardar cambios'], ['/settings/users', 'Valentina Soto'], ['/settings/providers', 'WhatsApp Business'],
      ['/automation-center', 'Lead Qualifier Agent'], ['/whatsapp', 'Rodrigo Paredes'], ['/activity', 'Demostración']
    ]) {
      await go(path, marker)
      expectNoErrors()
    }
  })

  it('en WhatsApp, abrir una conversación la marca como leída y un mensaje nuevo conserva el nombre', async () => {
    await go('/whatsapp', 'Marcela Ibáñez')
    const conversation = () => byText('#wa-conversations-panel > div', 'Marcela Ibáñez')
    expect(conversation().textContent).toMatch(/1\s*$|1\s*Score/)
    await click(conversation())
    await until(() => expect(text('#messages-container')).toContain('mover la llamada'))
    await ctx.supabase.from('whatsapp_conversations').insert({
      phone: '+56955501002', direction: 'inbound', message: 'A las 11 me acomoda.', lead_id: '20000000-0000-4000-8000-000000000002' })
    await until(() => expect(text('#messages-container')).toContain('A las 11 me acomoda.'))
    expect(conversation()).toBeTruthy()
  })

  it('filtra el pronóstico por vendedor', async () => {
    await go('/forecast', 'Por fecha de cierre')
    const all = document.querySelectorAll('.attention-item').length
    expect(text('main')).toContain('Catálogo B2B')
    const options = [...document.querySelectorAll('#forecast-owner option')].map((o) => o.textContent)
    expect(options).toEqual(['Todo el equipo', 'Diego Fuentes', 'Valentina Soto'])
    await fill('#forecast-owner', '00000000-0000-4000-8000-000000000002')
    expect(text('main')).not.toContain('Catálogo B2B')
    expect(document.querySelectorAll('.attention-item').length).toBeLessThan(all)
  })

  it('un puntaje de IA igual a 0 se muestra como análisis, no como pendiente', async () => {
    await go('/leads/20000000-0000-4000-8000-000000000004', 'Perfil del Prospecto')
    expect(text('main')).toContain('Solo pidió una lista de precios.')
    expect(text('main')).not.toContain('aún no está disponible')
  })

  it('asigna una tarea a otra persona', async () => {
    await go('/tasks', 'Revisar metas')
    await click(byText('main button', 'Nueva Tarea'))
    await until(() => expect(document.querySelectorAll('#task-assignee option').length).toBe(4))
    await fill('#task-title', 'Revisar contrato')
    await fill('#task-assignee', '00000000-0000-4000-8000-000000000003')
    document.querySelector('#task-title').form.dispatchEvent(new Event('submit', { cancelable: true }))
    await until(() => expect(text('main')).toContain('Revisar contrato'))
  })
})
