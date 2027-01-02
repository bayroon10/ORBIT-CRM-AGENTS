/**
 * Mini PostgREST: traduce las peticiones HTTP que genera supabase-js a SQL.
 *
 * Cubre solo lo que usa Orbit CRM (select con joins, eq/neq/gt/gte/lt/lte/is/in/like/ilike,
 * order, limit, offset, count, single, insert, update, delete). Ante algo que no
 * conoce responde error en vez de ignorarlo: un filtro omitido devolvería datos de más.
 */

const quote = (name) => `"${String(name).replace(/"/g, '""')}"`

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message)
    this.status = status
    this.body = { code, message, details, hint: null }
  }
}

/** Lee tablas, columnas y llaves foráneas una sola vez. */
export async function readCatalog(db) {
  const { rows: columns } = await db.query(`
    SELECT table_name, column_name, udt_name FROM information_schema.columns
    WHERE table_schema = 'public'`)
  const { rows: foreignKeys } = await db.query(`
    SELECT con.conname AS name, src.relname AS source, sa.attname AS source_column,
           dst.relname AS target, ta.attname AS target_column
    FROM pg_constraint con
    JOIN pg_class src ON src.oid = con.conrelid
    JOIN pg_class dst ON dst.oid = con.confrelid
    JOIN pg_namespace n ON n.oid = src.relnamespace AND n.nspname = 'public'
    JOIN pg_namespace m ON m.oid = dst.relnamespace AND m.nspname = 'public'
    JOIN pg_attribute sa ON sa.attrelid = con.conrelid AND sa.attnum = con.conkey[1]
    JOIN pg_attribute ta ON ta.attrelid = con.confrelid AND ta.attnum = con.confkey[1]
    WHERE con.contype = 'f' AND cardinality(con.conkey) = 1`)

  const tables = new Map()
  for (const { table_name, column_name, udt_name } of columns) {
    if (!tables.has(table_name)) tables.set(table_name, new Map())
    tables.get(table_name).set(column_name, udt_name)
  }
  return { tables, foreignKeys }
}

/** Separa por comas sin romper lo que va entre paréntesis o comillas. */
function splitTopLevel(text) {
  const parts = []
  let depth = 0
  let quoted = false
  let current = ''
  for (const char of text) {
    if (char === '"') quoted = !quoted
    if (!quoted && char === '(') depth++
    if (!quoted && char === ')') depth--
    if (char === ',' && depth === 0 && !quoted) {
      parts.push(current)
      current = ''
    } else {
      current += char
    }
  }
  if (current) parts.push(current)
  return parts
}

const columnType = (catalog, table, column) => {
  const type = catalog.tables.get(table)?.get(column)
  if (!type) throw new ApiError(400, '42703', `column ${table}.${column} does not exist`)
  return type
}

function findRelation(catalog, table, target, hint) {
  const matchesHint = (fk) => !hint || [fk.name, fk.source_column, fk.target, fk.source].includes(hint)
  const candidates = [
    ...catalog.foreignKeys.filter((fk) => fk.source === table && fk.target === target).map((fk) => ({ fk, many: false })),
    ...catalog.foreignKeys.filter((fk) => fk.target === table && fk.source === target).map((fk) => ({ fk, many: true }))
  ].filter(({ fk }) => matchesHint(fk))

  if (candidates.length === 0) {
    throw new ApiError(400, 'PGRST200', `Could not find a relationship between '${table}' and '${target}' in the schema cache`)
  }
  // Igual que PostgREST: si hay dos caminos (p. ej. company_id y tenant_id), exige el delimitador.
  if (candidates.length > 1) {
    throw new ApiError(300, 'PGRST201', `Could not embed because more than one relationship was found for '${table}' and '${target}'`)
  }
  return candidates[0]
}

/** Convierte `id, name:full_name, leads(full_name)` en la lista de columnas SQL. */
function buildSelect(catalog, table, alias, select, nextAlias) {
  return splitTopLevel(select).map((item) => {
    const embed = item.match(/^(?:([\w]+):)?([\w]+)(?:!([\w]+))?\((.*)\)$/s)
    if (embed) {
      const [, label, target, hint, inner] = embed
      const { fk, many } = findRelation(catalog, table, target, hint)
      const child = nextAlias()
      const columns = buildSelect(catalog, target, child, inner, nextAlias)
      const join = many
        ? `${child}.${quote(fk.source_column)} = ${alias}.${quote(fk.target_column)}`
        : `${child}.${quote(fk.target_column)} = ${alias}.${quote(fk.source_column)}`
      const rows = `SELECT ${columns} FROM public.${quote(target)} ${child} WHERE ${join}`
      const json = many
        ? `(SELECT coalesce(json_agg(row_to_json(j)), '[]'::json) FROM (${rows}) j)`
        : `(SELECT row_to_json(j) FROM (${rows}) j)`
      return `${json} AS ${quote(label || target)}`
    }
    if (item === '*') return `${alias}.*`
    const [, label, column] = item.match(/^(?:([\w]+):)?([\w]+)$/) || []
    if (!column) throw new ApiError(400, 'PGRST100', `failed to parse select parameter (${item})`)
    columnType(catalog, table, column)
    return `${alias}.${quote(column)} AS ${quote(label || column)}`
  }).join(', ')
}

const COMPARISONS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'LIKE', ilike: 'ILIKE' }
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'])

function buildWhere(catalog, table, alias, search, params) {
  const conditions = []
  for (const [column, expression] of search) {
    if (RESERVED.has(column)) continue
    const type = columnType(catalog, table, column)
    const target = `${alias}.${quote(column)}`
    const param = (value, cast = type) => {
      params.push(value)
      return `$${params.length}::text::${quote(cast)}`
    }
    const [, not, operator, value] = expression.match(/^(not\.)?(\w+)\.(.*)$/s) || []
    let condition
    if (operator === 'in') {
      const values = splitTopLevel(value.slice(1, -1)).map((v) => v.replace(/^"(.*)"$/s, '$1'))
      condition = values.length ? `${target} IN (${values.map((v) => param(v)).join(', ')})` : 'false'
    } else if (operator === 'is' && ['null', 'true', 'false'].includes(value)) {
      condition = `${target} IS ${value.toUpperCase()}`
    } else if (operator === 'like' || operator === 'ilike') {
      condition = `${target} ${COMPARISONS[operator]} ${param(value.replaceAll('*', '%'), 'text')}`
    } else if (COMPARISONS[operator]) {
      condition = `${target} ${COMPARISONS[operator]} ${param(value)}`
    } else {
      throw new ApiError(400, 'PGRST100', `failed to parse filter (${column}=${expression})`)
    }
    conditions.push(not ? `NOT (${condition})` : condition)
  }
  return conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
}

function buildOrder(catalog, table, alias, search) {
  const order = search.get('order')
  if (!order) return ''
  return 'ORDER BY ' + order.split(',').map((term) => {
    const [column, ...modifiers] = term.split('.')
    columnType(catalog, table, column)
    const direction = modifiers.includes('desc') ? 'DESC' : 'ASC'
    const nulls = modifiers.includes('nullsfirst') ? ' NULLS FIRST' : modifiers.includes('nullslast') ? ' NULLS LAST' : ''
    return `${alias}.${quote(column)} ${direction}${nulls}`
  }).join(', ')
}

/** Tope de filas por lectura que trae Supabase. Sin él, el demo escondería totales cortados. */
export const MAX_ROWS = 1000

const buildPage = (search, maxRows) => {
  const number = (key) => Number.parseInt(search.get(key), 10) || 0
  const limit = Math.min(search.has('limit') ? number('limit') : Infinity, maxRows)
  return `${limit === Infinity ? '' : `LIMIT ${limit}`} OFFSET ${number('offset')}`
}

function assertColumns(catalog, table, rows) {
  const known = catalog.tables.get(table)
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))]
  const unknown = columns.find((column) => !known.has(column))
  if (unknown) {
    throw new ApiError(400, 'PGRST204', `Could not find the '${unknown}' column of '${table}' in the schema cache`)
  }
  return columns
}

/**
 * Resuelve una petición a /rest/v1/<tabla> dentro de una transacción que ya tiene
 * puesto el rol y los claims del usuario.
 * @returns {Promise<{ status: number, body: any, headers?: Record<string,string> }>}
 */
export async function handleRest(tx, catalog, { method, table, search, headers, body }) {
  if (!catalog.tables.has(table)) {
    throw new ApiError(404, 'PGRST205', `Could not find the table 'public.${table}' in the schema cache`)
  }

  const prefer = headers.get('prefer') || ''
  const wantsRows = method === 'GET' || prefer.includes('return=representation')
  const params = []
  let aliases = 0
  const nextAlias = () => `t${++aliases}`
  const select = (search.get('select') || '*').replace(/\s+/g, '')

  let source = `public.${quote(table)}`
  let mutation = ''
  let readWhere = ''

  if (method === 'GET' || method === 'HEAD') {
    readWhere = buildWhere(catalog, table, 't0', search, params)
  } else if (method === 'POST') {
    const rows = Array.isArray(body) ? body : [body]
    const columns = assertColumns(catalog, table, rows)
    params.push(JSON.stringify(rows))
    const list = columns.map(quote).join(', ')
    mutation = `INSERT INTO ${source} (${list})
      SELECT ${list} FROM json_populate_recordset(null::${source}, $1::text::json)`
  } else if (method === 'PATCH') {
    const columns = assertColumns(catalog, table, [body])
    params.push(JSON.stringify(body))
    mutation = `UPDATE ${source} m SET ${columns.map((c) => `${quote(c)} = p.${quote(c)}`).join(', ')}
      FROM json_populate_record(null::${source}, $1::text::json) p
      ${buildWhere(catalog, table, 'm', search, params)}`
  } else if (method === 'DELETE') {
    mutation = `DELETE FROM ${source} m ${buildWhere(catalog, table, 'm', search, params)}`
  } else {
    throw new ApiError(405, 'PGRST117', `Unsupported HTTP method: ${method}`)
  }

  if (mutation && !wantsRows) {
    await tx.query(mutation, params)
    return { status: method === 'POST' ? 201 : 204, body: null }
  }

  let cte = ''
  if (mutation) {
    const returning = method === 'POST' ? '*' : 'm.*'
    cte = `WITH changed AS (${mutation} RETURNING ${returning})`
    source = 'changed'
  }

  const responseHeaders = {}
  if (prefer.includes('count=exact')) {
    const { rows } = await tx.query(`SELECT count(*)::int AS total FROM ${source} t0 ${readWhere}`, params)
    responseHeaders['content-range'] = `*/${rows[0].total}`
  }
  if (method === 'HEAD') return { status: 200, body: null, headers: responseHeaders }

  const columns = buildSelect(catalog, table, 't0', select, nextAlias)
  const { rows: [{ data }] } = await tx.query(
    `${cte} SELECT coalesce(json_agg(row_to_json(r)), '[]'::json) AS data FROM (
       SELECT ${columns} FROM ${source} t0 ${readWhere}
       ${buildOrder(catalog, table, 't0', search)} ${buildPage(search, mutation ? Infinity : MAX_ROWS)}
     ) r`, params)

  if ((headers.get('accept') || '').includes('vnd.pgrst.object+json')) {
    if (data.length !== 1) {
      throw new ApiError(406, 'PGRST116', 'Cannot coerce the result to a single JSON object', `The result contains ${data.length} rows`)
    }
    return { status: method === 'POST' ? 201 : 200, body: data[0], headers: responseHeaders }
  }
  return { status: method === 'POST' ? 201 : 200, body: data, headers: responseHeaders }
}
