/**
 * Enlaces y códigos QR sociales (se prueban en enlacesSociales.test.ts). La app usa HashRouter: los enlaces llevan la ruta tras «#».
 *   Jugador: <app>#/jugador/<id>?add=1  (al abrirlo propone añadir como amigo)
 *   Peña:    <app>#/pena/unirse/<CODIGO>
 */

export type EnlaceSocial = { tipo: 'jugador'; id: string; add: boolean } | { tipo: 'pena'; codigo: string }

const ID = /^[A-Za-z0-9_-]{1,64}$/
export const normalizarCodigo = (s: string) => s.trim().toUpperCase().replace(/[\s-]+/g, '')
export const codigoPenaValido = (s: string) => /^[A-Z0-9]{6,12}$/.test(normalizarCodigo(s))

export const enlaceJugador = (id: string, base: string) => `${base.replace(/#.*$/, '')}#/jugador/${encodeURIComponent(id)}?add=1`
export const enlacePena = (codigo: string, base: string) => `${base.replace(/#.*$/, '')}#/pena/unirse/${normalizarCodigo(codigo)}`

/**
 * Interpreta lo que se lee de un QR o se pega: un enlace completo de la app, una ruta «#/jugador/…», «/jugador/…»,
 * o un código de peña suelto. Devuelve null si no es nada de Palazo.
 */
export function parsearEnlace(texto: string): EnlaceSocial | null {
  const t = texto.trim()
  if (!t) return null
  const i = t.indexOf('#')
  const ruta = i >= 0 ? t.slice(i + 1) : t.startsWith('/') ? t : ''
  if (ruta) {
    const [camino, consulta = ''] = ruta.split('?')
    const partes = camino.split('/').filter(Boolean)
    if (partes[0] === 'jugador' && partes[1]) {
      let id = partes[1]
      try { id = decodeURIComponent(id) } catch { return null }
      if (!ID.test(id)) return null
      return { tipo: 'jugador', id, add: new URLSearchParams(consulta).get('add') === '1' }
    }
    if (partes[0] === 'pena' && partes[1] === 'unirse' && partes[2] && codigoPenaValido(partes[2])) return { tipo: 'pena', codigo: normalizarCodigo(partes[2]) }
    return null
  }
  return codigoPenaValido(t) && /^[A-Za-z0-9-\s]+$/.test(t) && !/^\d+$/.test(t) ? { tipo: 'pena', codigo: normalizarCodigo(t) } : null
}

/** Ruta interna de la app para un enlace ya interpretado. */
export const rutaDeEnlace = (e: EnlaceSocial) => (e.tipo === 'jugador' ? `/jugador/${encodeURIComponent(e.id)}${e.add ? '?add=1' : ''}` : `/pena/unirse/${e.codigo}`)
