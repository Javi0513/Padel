import { describe, expect, it, vi } from 'vitest'
import {
  aJson, esClaveExportable, esFuncionAusente, exportarLocal, nombreArchivo, nombreArchivoPartidos, obtenerExportacion, partidosCsv,
  traducirErrorExportacion, VERSION_ESQUEMA_EXPORTACION,
} from './exportarDatos'

const almacen = (datos: Record<string, string>) => {
  const claves = Object.keys(datos)
  return { length: claves.length, key: (i: number) => claves[i] ?? null, getItem: (k: string) => datos[k] ?? null }
}

describe('nombre de archivo', () => {
  it('usa la fecha local con ceros', () => {
    expect(nombreArchivo(new Date(2026, 0, 5, 23, 59))).toBe('palazo-mis-datos-2026-01-05.json')
    expect(nombreArchivo(new Date(2026, 11, 17), 'csv')).toBe('palazo-mis-datos-2026-12-17.csv')
    expect(nombreArchivoPartidos(new Date(2026, 11, 17))).toBe('palazo-mis-partidos-2026-12-17.csv')
  })
})

describe('exportación local', () => {
  const estado = {
    players: [{ id: 'me', nombre: 'Javi' }, { id: 'p2', nombre: 'Marta' }, { id: 'p3', nombre: 'Luis' }, { id: 'p4', nombre: 'Eva' }, { id: 'p5', nombre: 'Otro' }],
    matches: [
      { id: 'm1', fecha: '2026-03-01T10:00:00Z', parejaA: ['me', 'p2'], parejaB: ['p3', 'p4'], sets: [[6, 4], [6, 3]], ganador: 'A', tipo: 'competitivo', club: 'Club, Norte' },
      { id: 'm2', fecha: '2026-03-02T10:00:00Z', parejaA: ['p2', 'p3'], parejaB: ['p4', 'p5'], sets: [[6, 0]], ganador: 'A' },
    ],
    abiertos: [], torneos: [{ id: 't1' }], ligas: [],
  }
  const ahora = new Date('2026-12-17T10:00:00Z')
  const datos = {
    'padel-v1': JSON.stringify(estado),
    'padel-auth-v1': JSON.stringify({ email: 'x@y.z', password: 'secreta' }),
    'padel-outbox-v1': '[]',
    'palazo-logros-v1': JSON.stringify({ a: 1 }),
    'palazo-push-vapid': 'clave',
    'palazo.tutorial.v1.x': '1',
    'palazo-demo.padel-v1': '{}',
    'otra-app': '1',
  }

  it('incluye solo mis partidos con nombres y excluye sesión, push y otras apps', () => {
    const r = exportarLocal(almacen(datos), { claveEstado: 'padel-v1', demo: false, yoId: 'me', ahora }) as Record<string, any>
    expect(r.version_esquema).toBe(VERSION_ESQUEMA_EXPORTACION)
    expect(r.exportado_en).toBe('2026-12-17T10:00:00.000Z')
    expect(r.perfil.nombre).toBe('Javi')
    expect(r.partidos).toHaveLength(1)
    expect(r.partidos[0].pareja_a).toEqual(['tú', 'Marta'])
    expect(r.partidos[0].pareja_b).toEqual(['Luis', 'Eva'])
    expect(r.partidos[0].tu_lado).toBe('A')
    expect(Object.keys(r.datos_locales)).toEqual(['palazo-logros-v1'])
    expect(JSON.stringify(r)).not.toContain('secreta')
  })

  it('en la demo pública solo lee las claves con su prefijo', () => {
    const d = { 'palazo-demo.padel-v1': JSON.stringify(estado), 'padel-v1': '{}', 'palazo-demo.palazo-logros-v1': '{}' }
    const r = exportarLocal(almacen(d), { claveEstado: 'palazo-demo.padel-v1', demo: true, yoId: 'me', ahora }) as Record<string, any>
    expect(r.partidos).toHaveLength(1)
    expect(Object.keys(r.datos_locales)).toEqual(['palazo-demo.palazo-logros-v1'])
    expect(esClaveExportable('padel-v1', true)).toBe(false)
    expect(esClaveExportable('palazo-demo.padel-auth-v1', true)).toBe(false)
  })

  it('sin estado guardado no rompe', () => {
    const r = exportarLocal(almacen({}), { claveEstado: 'padel-v1', demo: false, yoId: 'me', ahora }) as Record<string, any>
    expect(r.partidos).toEqual([])
    expect(r.perfil).toBeNull()
  })

  it('el JSON sale indentado y el CSV escapa comas y trae cabecera', () => {
    const r = exportarLocal(almacen(datos), { claveEstado: 'padel-v1', demo: false, yoId: 'me', ahora })
    expect(aJson(r)).toContain('\n  "exportado_en"')
    const csv = partidosCsv(r)
    const lineas = csv.replace('\uFEFF', '').trim().split('\r\n')
    expect(lineas[0]).toBe('fecha,tipo,club,pista,pareja_a,pareja_b,resultado,ganador,tu_lado,estado')
    expect(lineas).toHaveLength(2)
    expect(lineas[1]).toContain('"Club, Norte"')
    expect(lineas[1]).toContain('6-4 6-3')
    expect(lineas[1]).toContain('tú y Marta')
  })

  it('el CSV sin partidos solo trae la cabecera', () => {
    expect(partidosCsv({}).replace('\uFEFF', '').trim().split('\r\n')).toHaveLength(1)
  })
})

describe('errores', () => {
  it('detecta la función ausente (PGRST202)', () => {
    expect(esFuncionAusente({ code: 'PGRST202', message: 'Could not find the function public.exportar_mis_datos' })).toBe(true)
    expect(traducirErrorExportacion({ code: 'PGRST202' })).toMatch(/aún no está en el servidor/)
    expect(esFuncionAusente({ code: '42501' })).toBe(false)
  })
  it('traduce red, sesión y desconocidos', () => {
    expect(traducirErrorExportacion(new Error('Failed to fetch'))).toMatch(/Sin conexión/)
    expect(traducirErrorExportacion({ code: '28000', message: 'no_autenticado' })).toMatch(/sesión/)
    expect(traducirErrorExportacion({ code: 'XX', message: 'boom' })).toMatch(/No se pudieron descargar/)
  })
  it('obtenerExportacion: servidor correcto, con error y que lanza', async () => {
    const local = vi.fn(() => ({ origen: 'local' }))
    expect(await obtenerExportacion({ cliente: null, local })).toEqual({ ok: true, datos: { origen: 'local' } })
    const ok = { rpc: vi.fn(async () => ({ data: { version_esquema: 1 }, error: null })) }
    expect(await obtenerExportacion({ cliente: ok, local })).toEqual({ ok: true, datos: { version_esquema: 1 } })
    expect(ok.rpc).toHaveBeenCalledWith('exportar_mis_datos')
    const ausente = { rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'x' } }) }
    const r = await obtenerExportacion({ cliente: ausente, local })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error).toMatch(/aún no está en el servidor/)
    const cae = { rpc: async () => { throw new Error('Failed to fetch') } }
    const r2 = await obtenerExportacion({ cliente: cae, local })
    expect(!r2.ok && r2.error).toMatch(/Sin conexión/)
    const vacia = { rpc: async () => ({ data: null, error: null }) }
    expect((await obtenerExportacion({ cliente: vacia, local })).ok).toBe(false)
    expect(local).toHaveBeenCalledTimes(1)
  })
})
