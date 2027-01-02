import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Los workflows de n8n son código sin compilador: un error se descubre cuando el agente
 * ya respondió mal. Estas pruebas leen los JSON y comprueban las reglas de SKILL_N8N.md.
 */
const dir = new URL('../../n8n/workflows/', import.meta.url)
const workflows = readdirSync(dir)
  .filter((file) => file === 'orchestrator.json' || file.startsWith('sub_'))
  .map((file) => ({ file, nodes: [JSON.parse(readFileSync(new URL(file, dir), 'utf8'))].flat()[0].nodes }))
const nodes = workflows.flatMap(({ file, nodes }) => nodes.map((node) => ({ file, node })))

const strings = (value, path = '') =>
  typeof value === 'string' ? [[path, value]]
    : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, child]) => strings(child, `${path}.${key}`))
      : []

/** Evalúa una expresión `={{ ... }}` como lo haría n8n, con datos de entrada dados. */
const evaluate = (expression, $json) => {
  const reference = () => ({ first: () => ({ json: $json }) })
  return new Function('$json', '$', '$now', `return ${expression.slice(3, -2)}`)($json, reference, '2026-12-24T12:00:00Z')
}

const runCode = (node, input, references) => {
  const $ = (name) => ({ first: () => ({ json: references[name] }) })
  return new Function('$input', '$', node.parameters.jsCode)({ first: () => ({ json: input }) }, $)[0].json
}

const findNode = (file, name) => nodes.find((entry) => entry.file === file && entry.node.name === name).node
const geminiReply = (payload) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] })

describe('workflows de n8n', () => {
  it('todo parámetro con {{ }} lleva el prefijo = (si no, n8n lo envía literal)', () => {
    const literal = nodes.flatMap(({ file, node }) => strings(node.parameters)
      .filter(([path, value]) => !path.endsWith('.jsCode') && value.includes('{{') && !value.startsWith('='))
      .map(([path]) => `${file} > ${node.name}${path}`))
    expect(literal).toEqual([])
  })

  it('ningún webhook acepta llamadas sin autenticar', () => {
    const open = nodes.filter(({ node }) => node.type.endsWith('.webhook') && !['headerAuth', 'jwtAuth'].includes(node.parameters.authentication))
    expect(open.map(({ file, node }) => `${file} > ${node.name}`)).toEqual([])
  })

  it('los automation_id fijos son UUID, como exige la llave foránea', () => {
    for (const { file, node } of nodes) {
      for (const [, value] of strings(node.parameters)) {
        for (const [, id] of value.matchAll(/automation_id: '([^']+)'/g)) {
          expect(id, `${file} > ${node.name}`).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
        }
      }
    }
  })

  it('los datos llegan al prompt y las comillas o saltos de línea no rompen el JSON', () => {
    const tricky = 'Ana "La Jefa"\nPérez \\ fin'
    const data = { full_name: tricky, raw_text: tricky, message: tricky, question: tricky, title: tricky, tasks: [{ title: tricky }], activities: [], metrics: { note: tricky } }
    const prompts = nodes.filter(({ node }) => String(node.parameters.url).includes('generativelanguage'))
    expect(prompts).toHaveLength(7)
    for (const { file, node } of prompts) {
      const body = JSON.parse(evaluate(node.parameters.jsonBody, data))
      const prompt = body.contents[0].parts[0].text
      expect(prompt, `${file} > ${node.name}`).toMatch(/La Jefa/)
      expect(prompt).not.toContain('{{')
      expect(body.generationConfig.maxOutputTokens).toBeGreaterThanOrEqual(2000)
    }
  })

  it('un puntaje 0 se guarda como 0 y uno inválido cae en 50', () => {
    const cases = [
      ['sub_lead_qualifier.json', 'ai_score'],
      ['sub_deal_risk.json', 'ai_risk_score']
    ]
    for (const [file, field] of cases) {
      const node = findNode(file, 'Parsear JSON de IA')
      const score = (value) => runCode(node, geminiReply({ score: value }), { 'Validar y Normalizar Datos': {} })[field]
      expect([score(0), score('0'), score(87), score(140), score('n/a')], file).toEqual([0, 0, 87, 100, 50])
    }
  })
})
