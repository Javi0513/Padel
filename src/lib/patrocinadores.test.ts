import { afterEach, describe, expect, it, vi } from 'vitest'
import { crearMensajeEstado, validarMensaje } from './directoMensajes'
import { FILAS_COMPARATIVA, LIMITES, mensajeLimite } from './planes'
import { dibujarPatrocinador } from './grabacion'
import {
  altoLogos, anadirPatrocinador, clavePatro, comprimirLogo, crearMensajePatro, dimensionesLogo, indicePagina, logoActual, logosSimultaneos, logosVisibles,
  MAX_BYTES_LOGO, MAX_PATROCINADORES, moverPatrocinador, msHastaCambio, normalizarPatrocinadores, origenPatrocinadores, paginasLogos, paraCanalCf,
  patrocinadoresEfectivos, PERIODO_ROTACION_MS, puedePatrocinadores, quitarPatrocinador, redimensionarLogo, renombrarPatrocinador,
  resolverPatrocinadoresDirecto, SIN_PATRO, urlLogoValida, validarArchivoLogo, validarMensajePatro, type Patrocinador,
} from './patrocinadores'

const https = (n: string) => `https://x.supabase.co/storage/v1/object/public/patrocinadores/u1/${n}.webp`
const DATA = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='
const logo = (n: string, nombre?: string): Patrocinador => ({ id: n, url: https(n), ...(nombre ? { nombre } : {}) })
const tres = [logo('a', 'Bar La Pista'), logo('b', 'Talleres Ruiz'), logo('c', 'Frutas Paqui')]

describe('validación del archivo', () => {
  it('acepta PNG, JPG y WebP', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) expect(validarArchivoLogo({ type, size: 1000 })).toBeNull()
  })
  it('rechaza SVG y otros tipos con motivo', () => {
    expect(validarArchivoLogo({ type: 'image/svg+xml', size: 1000 })).toMatch(/SVG/)
    expect(validarArchivoLogo({ type: 'application/pdf', size: 1000 })).toMatch(/PNG, JPG o WebP/)
    expect(validarArchivoLogo({ type: '', size: 1000 })).not.toBeNull()
  })
  it('rechaza vacío y demasiado grande', () => {
    expect(validarArchivoLogo({ type: 'image/png', size: 0 })).toMatch(/vacío/)
    expect(validarArchivoLogo({ type: 'image/png', size: 16 * 1024 * 1024 })).toMatch(/grande/)
  })
})

describe('redimensionado', () => {
  it('reduce a 400 px de lado manteniendo la proporción y no amplía', () => {
    expect(dimensionesLogo(1600, 800)).toEqual({ ancho: 400, alto: 200 })
    expect(dimensionesLogo(300, 900)).toEqual({ ancho: 133, alto: 400 })
    expect(dimensionesLogo(120, 80)).toEqual({ ancho: 120, alto: 80 })
    expect(dimensionesLogo(0, 0)).toEqual({ ancho: 1, alto: 1 })
  })
  it('comprime bajando la calidad y luego la escala hasta caber en 150 KB', async () => {
    const llamadas: [number, number][] = []
    const r = await comprimirLogo(async (escala, calidad) => { llamadas.push([escala, calidad]); return { size: escala === 1 ? 400_000 : escala === 0.8 && calidad <= 0.7 ? 100_000 : 400_000 } })
    expect(r.size).toBeLessThanOrEqual(MAX_BYTES_LOGO)
    expect(llamadas[0]).toEqual([1, 0.9])
    expect(llamadas.at(-1)).toEqual([0.8, 0.7])
  })
  it('si cabe a la primera no insiste, y si no cabe nunca lanza', async () => {
    const f = vi.fn(async () => ({ size: 10_000 }))
    await comprimirLogo(f)
    expect(f).toHaveBeenCalledTimes(1)
    await expect(comprimirLogo(async () => ({ size: 999_999 }))).rejects.toThrow(/150 KB/)
  })
})

describe('redimensionarLogo con navegador simulado', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  const simular = (ancho: number, alto: number, pesos: (w: number, h: number, tipo: string, calidad: number) => number, webp = true) => {
    const dibujos: { w: number; h: number }[] = []
    const lienzo = {
      width: 0, height: 0,
      getContext: () => ({ clearRect: () => undefined, drawImage: (_i: unknown, _x: number, _y: number, w: number, h: number) => dibujos.push({ w, h }) }),
      toBlob(cb: (b: Blob | null) => void, tipo: string, calidad: number) {
        const real = tipo === 'image/webp' && !webp ? 'image/png' : tipo
        cb({ size: pesos(this.width, this.height, real, calidad), type: real } as Blob)
      },
    }
    vi.stubGlobal('createImageBitmap', async () => ({ width: ancho, height: alto, close: () => undefined }))
    vi.stubGlobal('document', { createElement: () => lienzo })
    return dibujos
  }
  const archivo = (type = 'image/png', size = 50_000) => ({ type, size } as File)

  it('devuelve WebP ≤ 150 KB y ≤ 400 px', async () => {
    const dibujos = simular(2000, 1000, (w, h) => w * h * 2)
    const r = await redimensionarLogo(archivo())
    expect(r.tipo).toBe('image/webp')
    expect(r.extension).toBe('webp')
    expect(r.blob.size).toBeLessThanOrEqual(MAX_BYTES_LOGO)
    expect(Math.max(...dibujos.map((d) => Math.max(d.w, d.h)))).toBeLessThanOrEqual(400)
  })
  it('cae a PNG si el navegador no codifica WebP', async () => {
    simular(300, 300, () => 20_000, false)
    const r = await redimensionarLogo(archivo('image/jpeg'))
    expect(r.tipo).toBe('image/png')
    expect(r.extension).toBe('png')
  })
  it('rechaza SVG antes de leerlo y avisa si no cabe', async () => {
    simular(10, 10, () => 1)
    await expect(redimensionarLogo(archivo('image/svg+xml'))).rejects.toThrow(/SVG/)
    simular(400, 400, () => 900_000)
    await expect(redimensionarLogo(archivo())).rejects.toThrow(/150 KB/)
  })
  it('avisa si la imagen no se puede leer', async () => {
    vi.stubGlobal('createImageBitmap', async () => { throw new Error('x') })
    await expect(redimensionarLogo(archivo())).rejects.toThrow(/No se pudo leer/)
  })
})

describe('lista de logos', () => {
  it('urlLogoValida: https corto o data URL de imagen; nada más', () => {
    expect(urlLogoValida(https('a'))).toBe(true)
    expect(urlLogoValida(DATA)).toBe(true)
    expect(urlLogoValida(DATA, false)).toBe(false)
    expect(urlLogoValida('http://x.es/a.png')).toBe(false)
    expect(urlLogoValida('javascript:alert(1)')).toBe(false)
    expect(urlLogoValida('data:text/html;base64,AAAA')).toBe(false)
    expect(urlLogoValida('data:image/svg+xml;base64,AAAA')).toBe(false)
    expect(urlLogoValida(`https://x.es/${'a'.repeat(600)}`)).toBe(false)
    expect(urlLogoValida(42)).toBe(false)
  })
  it('normaliza datos no fiables: descarta lo inválido, recorta a 8, limpia nombres', () => {
    const l = normalizarPatrocinadores([
      { id: 'a', url: https('a'), nombre: '  Bar\u0000 La Pista  ' }, null, 'x', { url: 'http://mal' }, { url: https('b') }, { id: 'a', url: https('c') },
    ])
    expect(l).toHaveLength(3)
    expect(l[0]).toEqual({ id: 'a', url: https('a'), nombre: 'Bar La Pista' })
    expect(new Set(l.map((x) => x.id)).size).toBe(3)
    expect(normalizarPatrocinadores(Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, url: https(`l${i}`) })))).toHaveLength(MAX_PATROCINADORES)
    expect(normalizarPatrocinadores('no es lista')).toEqual([])
  })
  it('añadir respeta el máximo; quitar, mover y renombrar no tocan el original', () => {
    let l: Patrocinador[] = []
    for (let i = 0; i < 10; i++) l = anadirPatrocinador(l, logo(`l${i}`))
    expect(l).toHaveLength(8)
    const orig = [...tres]
    expect(moverPatrocinador(tres, 'a', 1).map((p) => p.id)).toEqual(['b', 'a', 'c'])
    expect(moverPatrocinador(tres, 'a', -1).map((p) => p.id)).toEqual(['a', 'b', 'c'])
    expect(moverPatrocinador(tres, 'c', 1).map((p) => p.id)).toEqual(['a', 'b', 'c'])
    expect(quitarPatrocinador(tres, 'b').map((p) => p.id)).toEqual(['a', 'c'])
    expect(renombrarPatrocinador(tres, 'a', 'Nuevo')[0].nombre).toBe('Nuevo')
    expect(renombrarPatrocinador(tres, 'a', '   ')[0].nombre).toBeUndefined()
    expect(tres).toEqual(orig)
  })
})

describe('herencia club → torneo → directo', () => {
  const club = [logo('club1'), logo('club2')]
  const torneo = [logo('t1')]
  const directo = [logo('d1'), logo('d2'), logo('d3')]
  it('el nivel más cercano manda', () => {
    expect(patrocinadoresEfectivos({ club }).map((p) => p.id)).toEqual(['club1', 'club2'])
    expect(patrocinadoresEfectivos({ club, torneo }).map((p) => p.id)).toEqual(['t1'])
    expect(patrocinadoresEfectivos({ club, torneo, directo }).map((p) => p.id)).toEqual(['d1', 'd2', 'd3'])
    expect(patrocinadoresEfectivos({})).toEqual([])
  })
  it('una lista vacía personalizada significa «ninguno», no «hereda»', () => {
    expect(patrocinadoresEfectivos({ club, torneo: [] })).toEqual([])
    expect(origenPatrocinadores({ club, torneo: [] })).toBe('torneo')
    expect(origenPatrocinadores({ club })).toBe('club')
    expect(origenPatrocinadores({ club, torneo, directo })).toBe('directo')
    expect(origenPatrocinadores({})).toBe('ninguno')
  })
  it('un directo hereda del torneo elegido (que a su vez hereda del club) o del club del partido', () => {
    const base = { fuente: 'heredado' as const, propios: [] as Patrocinador[] }
    expect(resolverPatrocinadoresDirecto(base, { club: { patrocinadores: club } }).map((p) => p.id)).toEqual(['club1', 'club2'])
    expect(resolverPatrocinadoresDirecto({ ...base, torneoId: 'T' }, { club: { patrocinadores: club }, torneo: { patrocinadores: torneo, club: { patrocinadores: club } } }).map((p) => p.id)).toEqual(['t1'])
    expect(resolverPatrocinadoresDirecto({ ...base, torneoId: 'T' }, { torneo: { club: { patrocinadores: club } } }).map((p) => p.id)).toEqual(['club1', 'club2'])
    expect(resolverPatrocinadoresDirecto({ ...base, torneoId: 'T' }, { club: { patrocinadores: club }, torneo: null }).map((p) => p.id)).toEqual(['club1', 'club2'])
    expect(resolverPatrocinadoresDirecto({ fuente: 'propios', propios: directo, torneoId: 'T' }, { club: { patrocinadores: club } })).toHaveLength(3)
    expect(resolverPatrocinadoresDirecto(base, {})).toEqual([])
  })
})

describe('permisos por plan', () => {
  it('Gratis no; Pro sí', () => {
    expect(LIMITES.gratis.patrocinadores).toBe(false)
    expect(LIMITES.pro.patrocinadores).toBe(true)
    expect(puedePatrocinadores('gratis')).toBe(false)
    expect(puedePatrocinadores('pro')).toBe(true)
  })
  it('un club verificado con plan Club o Club Pro lo desbloquea aunque el usuario sea Gratis', () => {
    expect(puedePatrocinadores('gratis', { verificado: true, clubPlan: 'club' })).toBe(true)
    expect(puedePatrocinadores('gratis', { verificado: true, clubPlan: 'club_pro' })).toBe(true)
    expect(puedePatrocinadores('gratis', { verificado: false, clubPlan: 'club_pro' })).toBe(false)
    expect(puedePatrocinadores('gratis', { verificado: true })).toBe(false)
    expect(puedePatrocinadores('gratis', null)).toBe(false)
  })
  it('la comparativa y el aviso de límite lo recogen', () => {
    expect(FILAS_COMPARATIVA.find((f) => f.etiqueta === 'Logos de patrocinadores en el directo')).toEqual({ etiqueta: 'Logos de patrocinadores en el directo', gratis: '—', pro: '✓' })
    expect(mensajeLimite('patrocinadores')).toMatchObject({ boton: 'Hazte Pro' })
    expect(mensajeLimite('patrocinadores').texto).toMatch(/Hazte Pro/)
  })
})

describe('rotación', () => {
  const ocho = Array.from({ length: 8 }, (_, i) => logo(`l${i}`))
  it('cuántos logos a la vez según el ancho de la franja', () => {
    expect(logosSimultaneos(150)).toBe(1)
    expect(logosSimultaneos(270)).toBe(2)
    expect(logosSimultaneos(450)).toBe(3)
    expect(logosSimultaneos(900)).toBe(4)
    expect(logosSimultaneos(0)).toBe(1)
    expect(altoLogos(100)).toBe(20)
    expect(altoLogos(300)).toBe(39)
    expect(altoLogos(2000)).toBe(60)
  })
  it('agrupa en páginas', () => {
    expect(paginasLogos(ocho, 3).map((p) => p.length)).toEqual([3, 3, 2])
    expect(paginasLogos(ocho, 4)).toHaveLength(2)
    expect(paginasLogos(tres, 4)).toHaveLength(1)
    expect(paginasLogos([], 2)).toEqual([])
  })
  it('cambia cada 6 s según el reloj y da la vuelta', () => {
    expect(PERIODO_ROTACION_MS).toBe(6000)
    expect(indicePagina(3, 0)).toBe(0)
    expect(indicePagina(3, 5999)).toBe(0)
    expect(indicePagina(3, 6000)).toBe(1)
    expect(indicePagina(3, 12_000)).toBe(2)
    expect(indicePagina(3, 18_000)).toBe(0)
    expect(indicePagina(1, 99_999)).toBe(0)
    expect(msHastaCambio(6500)).toBe(5500)
    expect(msHastaCambio(6000)).toBe(6000)
  })
  it('logosVisibles y logoActual (grabación) siguen el mismo reloj', () => {
    expect(logosVisibles(ocho, 3, 0).map((p) => p.id)).toEqual(['l0', 'l1', 'l2'])
    expect(logosVisibles(ocho, 3, 6000).map((p) => p.id)).toEqual(['l3', 'l4', 'l5'])
    expect(logosVisibles(ocho, 3, 12_000).map((p) => p.id)).toEqual(['l6', 'l7'])
    expect(logosVisibles(tres, 4, 50_000)).toHaveLength(3) // si todo cabe no rota
    expect(logosVisibles([], 2, 0)).toEqual([])
    expect(logoActual(tres, 0)?.id).toBe('a')
    expect(logoActual(tres, 6000)?.id).toBe('b')
    expect(logoActual(tres, 18_000)?.id).toBe('a')
    expect(logoActual([], 0)).toBeNull()
  })
})

describe('canal del marcador', () => {
  it('el mensaje ida y vuelta conserva los logos', () => {
    const m = crearMensajePatro({ mostrar: true, lista: tres })
    expect(m).toEqual({ t: 'patro', mostrar: true, lista: tres })
    expect(validarMensajePatro(JSON.parse(JSON.stringify(m)))).toEqual(m)
    expect(validarMensaje(JSON.parse(JSON.stringify(m)))).toEqual(m)
  })
  it('acepta data URL por P2P pero descarta lo peligroso o mal formado', () => {
    expect(validarMensajePatro({ t: 'patro', mostrar: true, lista: [{ id: 'a', url: DATA }] })?.lista).toHaveLength(1)
    expect(validarMensajePatro({ t: 'patro', mostrar: true, lista: [{ id: 'a', url: 'javascript:1' }, { id: 'b', url: 'http://x.es/a.png' }] })?.lista).toEqual([])
    expect(validarMensajePatro({ t: 'patro', mostrar: 'si', lista: [] })).toBeNull()
    expect(validarMensajePatro({ t: 'patro', mostrar: true, lista: 'x' })).toBeNull()
    expect(validarMensajePatro({ t: 'patro', mostrar: true, lista: Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, url: https(`l${i}`) })) })).toBeNull()
    expect(validarMensajePatro({ t: 'otro' })).toBeNull()
    expect(validarMensajePatro(null)).toBeNull()
  })
  it('el estado del marcador NO lleva los logos (no se reenvían con cada punto)', () => {
    const e = crearMensajePatro({ mostrar: true, lista: tres })
    const est = crearMensajeEstado({ nombreA: 'A', nombreB: 'B', puntoOro: false, puntos: ['A', 'B'] })
    expect(JSON.stringify(est)).not.toContain('patro')
    expect(JSON.stringify(est)).not.toContain('supabase')
    expect(e.lista).toHaveLength(3)
  })
  it('la clave cambia solo cuando cambian los logos (caché para no reenviar)', () => {
    const k = clavePatro({ mostrar: true, lista: tres })
    expect(k).not.toBe('')
    expect(clavePatro({ mostrar: true, lista: [...tres] })).toBe(k)
    expect(clavePatro({ mostrar: true, lista: [tres[1], tres[0], tres[2]] })).not.toBe(k)
    expect(clavePatro({ mostrar: true, lista: [tres[0], tres[1]] })).not.toBe(k)
    expect(clavePatro({ mostrar: false, lista: tres })).toBe('')
    expect(clavePatro(SIN_PATRO)).toBe('')
    expect(clavePatro(null)).toBe('')
  })
  it('por Realtime (broadcast) solo viajan URLs, no data URLs', () => {
    const d = paraCanalCf({ mostrar: true, lista: [logo('a'), { id: 'z', url: DATA }] })
    expect(d.lista.map((p) => p.id)).toEqual(['a'])
    expect(paraCanalCf({ mostrar: false, lista: tres }).mostrar).toBe(false)
  })
})

describe('logo en la grabación', () => {
  it('dibuja la etiqueta, la pastilla y el logo en la esquina inferior derecha dentro del lienzo', () => {
    const llamadas: { fn: string; args: unknown[] }[] = []
    const ctx = new Proxy({}, {
      get: (_t, p: string) => (...args: unknown[]) => { llamadas.push({ fn: p, args }) },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D
    const imagen = {} as CanvasImageSource
    dibujarPatrocinador(ctx, imagen, { width: 400, height: 100 })
    expect(llamadas.find((c) => c.fn === 'drawImage')!.args[0]).toBe(imagen)
    const dib = llamadas.find((c) => c.fn === 'drawImage')!
    const [, x, y, w, h] = dib.args as [unknown, number, number, number, number]
    expect(x + w).toBeLessThanOrEqual(1280 - 24)
    expect(y + h).toBeLessThanOrEqual(720 - 24)
    expect(x).toBeGreaterThan(640) // a la derecha, lejos del marcador (arriba a la izquierda)
    expect(y).toBeGreaterThan(360)
    expect(w).toBeLessThanOrEqual(190)
    expect(h).toBeLessThanOrEqual(56)
    expect(llamadas.some((c) => c.fn === 'fillText' && c.args[0] === 'PATROCINADO POR')).toBe(true)
  })
})
