/**
 * Patrocinadores en el directo (v0.21.0): subida de logos y ajustes de cada directo.
 * Con servidor, los logos van a Supabase Storage (bucket público `patrocinadores`, ruta `<user_id>/<uuid>.webp`, ver
 * supabase/migrations/0012_patrocinadores.sql). Sin servidor (local/demo) se guardan como data URL (≤ 150 KB) en localStorage.
 * Los de club van en `clubes.patrocinadores` (data/clubes.ts) y los de torneo en la config del torneo (data/acciones.ts).
 */
import { useSyncExternalStore } from 'react'
import { modoRemoto, supabase } from '../lib/supabase'
import {
  BUCKET_PATROCINADORES, blobADataUrl, idPatrocinador, normalizarPatrocinadores, redimensionarLogo, validarArchivoLogo, type Patrocinador,
} from '../lib/patrocinadores'
import { idActual } from './authStore'
import { clave } from '../lib/entorno'

export type ResLogo = { ok: true; valor: Patrocinador } | { ok: false; error: string }

const uuid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`)

/** Valida, redimensiona (≤ 400 px) y comprime (≤ 150 KB) el archivo y lo guarda: Storage con servidor, data URL sin él. */
export async function subirLogo(archivo: File, nombre?: string): Promise<ResLogo> {
  const motivo = validarArchivoLogo(archivo)
  if (motivo) return { ok: false, error: motivo }
  let proc
  try { proc = await redimensionarLogo(archivo) } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'No se pudo procesar la imagen.' } }
  const id = idPatrocinador()
  const base = nombre?.trim() ? { nombre: nombre.trim().slice(0, 40) } : {}
  if (!modoRemoto || !supabase) {
    try { return { ok: true, valor: { id, url: await blobADataUrl(proc.blob), ...base } } } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'No se pudo leer la imagen.' } }
  }
  const yo = idActual()
  if (!yo) return { ok: false, error: 'Inicia sesión para subir logos.' }
  const ruta = `${yo}/${uuid()}.${proc.extension}`
  const { error } = await supabase.storage.from(BUCKET_PATROCINADORES).upload(ruta, proc.blob, { contentType: proc.tipo, cacheControl: '31536000', upsert: false })
  if (error) return { ok: false, error: 'No se pudo subir el logo. Inténtalo de nuevo (¿está activa la migración de patrocinadores?).' }
  const { data } = supabase.storage.from(BUCKET_PATROCINADORES).getPublicUrl(ruta)
  return { ok: true, valor: { id, url: data.publicUrl, ...base } }
}

/* ------------------------------ Ajustes de cada directo ------------------------------ */

/** Cómo se eligen los logos de un directo: heredados (torneo o club) o propios. */
export interface AjustesPatroDirecto {
  mostrar: boolean
  fuente: 'heredado' | 'propios'
  /** Con `heredado`: torneo del que se heredan (si no, los del club del partido) */
  torneoId?: string
  propios: Patrocinador[]
}

export const AJUSTES_PATRO_INICIALES: AjustesPatroDirecto = { mostrar: true, fuente: 'heredado', propios: [] }

const CLAVE = clave('palazo-patro-directo-v1')
let mapa: Record<string, AjustesPatroDirecto> = (() => {
  try { const r = JSON.parse(localStorage.getItem(CLAVE) ?? '{}'); return r && typeof r === 'object' ? (r as Record<string, AjustesPatroDirecto>) : {} } catch { return {} }
})()
let version = 0
const oyentes = new Set<() => void>()
const suscribir = (o: () => void) => { oyentes.add(o); return () => { oyentes.delete(o) } }

const limpiar = (a: Partial<AjustesPatroDirecto> | undefined): AjustesPatroDirecto => ({
  mostrar: a?.mostrar !== false,
  fuente: a?.fuente === 'propios' ? 'propios' : 'heredado',
  ...(typeof a?.torneoId === 'string' && a.torneoId ? { torneoId: a.torneoId } : {}),
  propios: normalizarPatrocinadores(a?.propios, true),
})

export const leerAjustesPatro = (matchId: string): AjustesPatroDirecto => limpiar(mapa[matchId])

export function guardarAjustesPatro(matchId: string, a: AjustesPatroDirecto) {
  mapa = { ...mapa, [matchId]: limpiar(a) }
  try { localStorage.setItem(CLAVE, JSON.stringify(mapa)) } catch { /* sin almacenamiento */ }
  version++
  oyentes.forEach((o) => o())
}

/** Ajustes de patrocinadores de un directo (se guardan en este dispositivo). */
export function useAjustesPatro(matchId: string): [AjustesPatroDirecto, (a: AjustesPatroDirecto) => void] {
  useSyncExternalStore(suscribir, () => version, () => version)
  return [leerAjustesPatro(matchId), (a) => guardarAjustesPatro(matchId, a)]
}
