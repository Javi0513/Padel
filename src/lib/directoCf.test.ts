import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
const rpc = vi.fn()
vi.mock('./supabase', () => ({ modoRemoto: true, supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) }, rpc: (...a: unknown[]) => rpc(...a) } }))

import { elegibleCf, ErrorDirectoCf, llamarDirecto } from './directoCf'
import { avisoFallbackEmisor, modoEmision } from './directoCfLogica'

beforeEach(() => { invoke.mockReset(); rpc.mockReset() })

describe('llamarDirecto (función directo)', () => {
  it('devuelve los datos si ok', async () => {
    invoke.mockResolvedValue({ data: { ok: true, directo: 'x', sdp: 'v=0' }, error: null })
    await expect(llamarDirecto({ accion: 'emitir' })).resolves.toMatchObject({ directo: 'x' })
    expect(invoke).toHaveBeenCalledWith('directo', { body: { accion: 'emitir' } })
  })
  it('traduce los códigos del servidor (lleno, cupo_mes…)', async () => {
    invoke.mockResolvedValue({ data: { ok: false, codigo: 'lleno', mensaje: 'Este directo está lleno' }, error: null })
    await expect(llamarDirecto({ accion: 'ver' })).rejects.toMatchObject({ codigo: 'lleno' })
    invoke.mockResolvedValue({ data: { ok: false, codigo: 'cupo_mes' }, error: null })
    await expect(llamarDirecto({ accion: 'ver' })).rejects.toMatchObject({ codigo: 'cupo_mes' })
  })
  it('función no desplegada o sin red: error «red» (y el emisor cae a PeerJS con aviso)', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('404') })
    const e = await llamarDirecto({ accion: 'emitir' }).catch((x) => x)
    expect(e).toBeInstanceOf(ErrorDirectoCf)
    expect(e.codigo).toBe('red')
    expect(avisoFallbackEmisor(e.codigo)).toContain('modo normal')
    invoke.mockRejectedValue(new TypeError('fetch failed'))
    await expect(llamarDirecto({ accion: 'emitir' })).rejects.toMatchObject({ codigo: 'red' })
  })
  it('respuesta con forma inesperada: cf_error', async () => {
    invoke.mockResolvedValue({ data: 'hola', error: null })
    await expect(llamarDirecto({ accion: 'ver' })).rejects.toMatchObject({ codigo: 'cf_error' })
  })
})

describe('elegibleCf', () => {
  it('elegible si el RPC devuelve el club', async () => {
    rpc.mockResolvedValue({ data: { club_id: 'c1', club: 'Club Norte' }, error: null })
    const el = await elegibleCf()
    expect(el).toEqual({ clubId: 'c1', club: 'Club Norte' })
    expect(modoEmision({ servidor: true, elegible: el !== null, conVideo: true, conRoles: false })).toBe('cf')
  })
  it('no elegible (null, error o sin 0011): PeerJS', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    expect(await elegibleCf()).toBeNull()
    rpc.mockResolvedValue({ data: null, error: { message: 'function does not exist' } })
    expect(await elegibleCf()).toBeNull()
    rpc.mockRejectedValue(new Error('red'))
    expect(await elegibleCf()).toBeNull()
  })
})
