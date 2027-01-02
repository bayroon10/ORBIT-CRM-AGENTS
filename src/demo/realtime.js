import { asUser } from './database.js'
import { userIdFromToken } from './server.js'

const CHANNEL = 'demo_changes'
const TABLES = ['leads', 'activities', 'whatsapp_conversations']

/** Avisa por NOTIFY los cambios de las tablas publicadas, también los que hacen otros triggers. */
export async function installChangeFeed(db) {
  await db.exec(`
    CREATE SCHEMA demo;
    CREATE FUNCTION demo.notify_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
    BEGIN
      PERFORM pg_notify('${CHANNEL}', json_build_object('table', TG_TABLE_NAME, 'type', TG_OP, 'id', NEW.id)::text);
      RETURN NULL;
    END $$;
    ${TABLES.map((table) => `
      CREATE TRIGGER demo_notify AFTER INSERT OR UPDATE ON public.${table}
      FOR EACH ROW EXECUTE FUNCTION demo.notify_change();`).join('')}
  `)
}

/**
 * WebSocket que habla el protocolo de Supabase Realtime contra la base local.
 * Antes de entregar un cambio relee la fila CON el rol del suscriptor: si RLS no se
 * la deja ver, no la recibe. Es el mismo criterio que aplica Realtime en producción.
 */
export function createDemoWebSocket(ready) {
  const sockets = new Set()

  ready.then(({ db }) => db.listen(CHANNEL, (payload) => {
    const change = JSON.parse(payload)
    for (const socket of sockets) socket.deliver(db, change)
  })).catch(() => {}) // El error de arranque ya lo muestra la primera consulta.

  return class DemoWebSocket {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3

    constructor(url) {
      this.url = url
      this.readyState = DemoWebSocket.CONNECTING
      this.binaryType = 'arraybuffer'
      this.bufferedAmount = 0
      this.channels = new Map()
      ready.then(() => {
        if (this.readyState !== DemoWebSocket.CONNECTING) return
        this.readyState = DemoWebSocket.OPEN
        sockets.add(this)
        this.onopen?.({})
      }).catch((error) => this.onerror?.(error))
    }

    emit(joinRef, ref, topic, event, payload) {
      if (this.readyState === DemoWebSocket.OPEN) {
        this.onmessage?.({ data: JSON.stringify([joinRef, ref, topic, event, payload]) })
      }
    }

    send(raw) {
      if (typeof raw !== 'string') return
      const [joinRef, ref, topic, event, payload] = JSON.parse(raw)
      let response = {}
      if (event === 'phx_join') {
        const changes = (payload.config?.postgres_changes ?? []).map((filter, index) => ({ id: index + 1, ...filter }))
        this.channels.set(topic, { joinRef, changes, userId: userIdFromToken(payload.access_token ?? '') })
        response = { postgres_changes: changes }
      } else if (event === 'phx_leave') {
        this.channels.delete(topic)
      } else if (event === 'access_token' && this.channels.has(topic)) {
        this.channels.get(topic).userId = userIdFromToken(payload.access_token ?? '')
      }
      queueMicrotask(() => this.emit(joinRef, ref, topic, 'phx_reply', { status: 'ok', response }))
    }

    async deliver(db, { table, type, id }) {
      for (const [topic, channel] of this.channels) {
        const ids = channel.changes
          .filter((change) => change.table === table && ['*', type].includes(change.event))
          .map((change) => change.id)
        if (!ids.length) continue

        const { rows: [row] } = await asUser(db, channel.userId, (tx) =>
          tx.query(`SELECT row_to_json(t) AS record FROM public.${table} t WHERE id = $1`, [id]))
        if (!row) continue

        this.emit(channel.joinRef, null, topic, 'postgres_changes', {
          ids,
          data: {
            schema: 'public', table, type, record: row.record, old_record: { id },
            columns: Object.keys(row.record).map((name) => ({ name, type: 'text' })),
            commit_timestamp: new Date().toISOString(), errors: null
          }
        })
      }
    }

    close(code = 1000, reason = '') {
      this.readyState = DemoWebSocket.CLOSED
      sockets.delete(this)
      this.onclose?.({ code, reason, wasClean: true })
    }
  }
}
