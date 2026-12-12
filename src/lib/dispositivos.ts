/**
 * Dispositivos por cuenta (Gratis 2, Pro 5): lógica pura. Cada dispositivo tiene un id aleatorio guardado en el navegador
 * y un nombre legible («iPhone · Safari») sacado del user agent, sin datos personales. El servidor aplica el límite en
 * `registrar_dispositivo` (supabase/migrations/0009_planes.sql).
 */

export interface Dispositivo {
  id: string
  nombre: string
  /** ISO */
  ultimaVez: string
  creado?: string
}

/** Respuesta de `registrar_dispositivo`. */
export type EstadoRegistro = 'ok' | 'limite' | 'revocado'
export interface ResultadoRegistro {
  estado: EstadoRegistro
  limite: number
  dispositivos: Dispositivo[]
}

/** «iPhone · Safari», «Windows · Chrome»… Solo sistema y navegador. */
export function nombreDispositivo(ua: string): string {
  const u = ua || ''
  const so = /iPhone/i.test(u) ? 'iPhone'
    : /iPad/i.test(u) ? 'iPad'
      : /Android/i.test(u) ? 'Android'
        : /Windows/i.test(u) ? 'Windows'
          : /Mac OS X|Macintosh/i.test(u) ? 'Mac'
            : /CrOS/i.test(u) ? 'Chromebook'
              : /Linux/i.test(u) ? 'Linux'
                : 'Dispositivo'
  const nav = /Edg(e|A|iOS)?\//i.test(u) ? 'Edge'
    : /OPR\/|Opera/i.test(u) ? 'Opera'
      : /SamsungBrowser/i.test(u) ? 'Samsung Internet'
        : /Firefox|FxiOS/i.test(u) ? 'Firefox'
          : /CriOS|Chrome\//i.test(u) ? 'Chrome'
            : /Safari\//i.test(u) ? 'Safari'
              : 'Navegador'
  return `${so} · ${nav}`
}

/** Id aleatorio de 24 caracteres (a-z0-9) para un dispositivo nuevo. */
export function nuevoIdDispositivo(aleatorio: (n: number) => number = (n) => Math.floor(Math.random() * n)): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789'
  let id = 'd'
  for (let i = 0; i < 23; i++) id += abc[aleatorio(abc.length)]
  return id
}

/** «ahora», «hace 5 min», «hace 3 h», «ayer», «hace 4 días». */
export function textoUltimaVez(iso: string, ahora: number = Date.now()): string {
  const min = Math.max(0, Math.round((ahora - Date.parse(iso)) / 60000))
  if (!Number.isFinite(min) || min < 2) return 'ahora'
  if (min < 60) return `hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `hace ${h} h`
  const d = Math.round(h / 24)
  return d === 1 ? 'ayer' : `hace ${d} días`
}

interface FilaDispositivo { id?: unknown; nombre?: unknown; ultima_vez?: unknown; creado?: unknown }

/** Valida la respuesta del servidor (jsonb) y la convierte a tipos de la app; null si no tiene el formato esperado. */
export function leerRegistro(raw: unknown): ResultadoRegistro | null {
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as { estado?: unknown; limite?: unknown; dispositivos?: unknown }
  if (o.estado !== 'ok' && o.estado !== 'limite' && o.estado !== 'revocado') return null
  const lista = Array.isArray(o.dispositivos) ? (o.dispositivos as FilaDispositivo[]) : []
  return {
    estado: o.estado,
    limite: typeof o.limite === 'number' ? o.limite : Number(o.limite) || 2,
    dispositivos: lista.filter((d) => typeof d.id === 'string').map((d) => ({
      id: d.id as string,
      nombre: typeof d.nombre === 'string' && d.nombre ? d.nombre : 'Dispositivo',
      ultimaVez: typeof d.ultima_vez === 'string' ? d.ultima_vez : new Date().toISOString(),
      ...(typeof d.creado === 'string' ? { creado: d.creado } : {}),
    })),
  }
}
