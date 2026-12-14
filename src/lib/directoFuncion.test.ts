import { describe, expect, it, vi } from 'vitest'
import {
  cfCerrarPistas, cfCrearSesion, cfPublicar, cfRenegociar, cfSuscribir, ErrorCf, esSdp, esUuid, procesar, validarPistas, type ConfigCf,
} from '../../supabase/functions/directo/index'

const SDP = 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\n'
const respuesta = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } })
const cfg = (f: typeof fetch): ConfigCf => ({ appId: 'APP1', token: 'SECRETO', fetchFn: f })

describe('módulo Cloudflare de la Edge Function (con fetch simulado)', () => {
  it('crea sesión: POST sessions/new con el token en Authorization', async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ sessionId: 'S1' }))
    expect(await cfCrearSesion(cfg(f))).toBe('S1')
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://rtc.live.cloudflare.com/v1/apps/APP1/sessions/new')
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Bearer SECRETO')
  })
  it('publica pistas locales y lee la answer', async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ sessionDescription: { type: 'answer', sdp: 'ANS' }, tracks: [{ mid: '0', trackName: 'video' }, { mid: '1', trackName: 'audio' }] }))
    const r = await cfPublicar(cfg(f), 'S1', SDP, [{ mid: '0', trackName: 'video' }, { mid: '1', trackName: 'audio' }])
    expect(r).toEqual({ sdp: 'ANS', pistas: [{ mid: '0', trackName: 'video' }, { mid: '1', trackName: 'audio' }] })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://rtc.live.cloudflare.com/v1/apps/APP1/sessions/S1/tracks/new')
    expect(JSON.parse(init.body)).toEqual({
      sessionDescription: { type: 'offer', sdp: SDP },
      tracks: [{ location: 'local', mid: '0', trackName: 'video' }, { location: 'local', mid: '1', trackName: 'audio' }],
    })
  })
  it('suscribe a pistas remotas y devuelve la oferta de Cloudflare', async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ requiresImmediateRenegotiation: true, sessionDescription: { type: 'offer', sdp: 'OFERTA' }, tracks: [{ mid: '0', trackName: 'video', sessionId: 'E1' }] }))
    const r = await cfSuscribir(cfg(f), 'V1', 'E1', ['video'])
    expect(r.sdp).toBe('OFERTA')
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ tracks: [{ location: 'remote', sessionId: 'E1', trackName: 'video' }] })
  })
  it('renegocia (PUT) y cierra pistas', async () => {
    const f = vi.fn().mockImplementation(() => Promise.resolve(respuesta({})))
    await cfRenegociar(cfg(f), 'V1', 'RESP')
    expect(f.mock.calls[0][0]).toContain('/sessions/V1/renegotiate')
    expect(f.mock.calls[0][1].method).toBe('PUT')
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ sessionDescription: { type: 'answer', sdp: 'RESP' } })
    await cfCerrarPistas(cfg(f), 'S1', ['0', '1'])
    expect(f.mock.calls[1][0]).toContain('/sessions/S1/tracks/close')
    expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({ tracks: [{ mid: '0' }, { mid: '1' }], force: true })
  })
  it('errores: HTTP no ok, pista rechazada, SDP ausente, red; el mensaje nunca lleva el token', async () => {
    await expect(cfCrearSesion(cfg(vi.fn().mockResolvedValue(respuesta({ error: 'SECRETO' }, 401))))).rejects.toThrow('Cloudflare respondió 401')
    await expect(cfCrearSesion(cfg(vi.fn().mockResolvedValue(respuesta({}))))).rejects.toBeInstanceOf(ErrorCf)
    await expect(cfPublicar(cfg(vi.fn().mockResolvedValue(respuesta({ sessionDescription: { type: 'answer', sdp: 'A' }, tracks: [{ mid: '0', trackName: 'video', errorCode: 'bad' }] }))), 'S', SDP, [{ mid: '0', trackName: 'video' }])).rejects.toThrow('Pista rechazada')
    await expect(cfSuscribir(cfg(vi.fn().mockResolvedValue(respuesta({ tracks: [] }))), 'V', 'E', ['video'])).rejects.toThrow('SDP')
    const caida = (await cfCrearSesion(cfg(vi.fn().mockRejectedValue(new Error('SECRETO caído')))).catch((e) => e)) as Error
    expect(caida.message).toBe('Cloudflare no responde')
    expect(caida.message).not.toContain('SECRETO')
  })
})

describe('validaciones de la función', () => {
  it('pistas: solo video/audio, mids numéricos, sin repetir', () => {
    expect(validarPistas([{ mid: '0', trackName: 'video' }, { mid: '1', trackName: 'audio' }])).toHaveLength(2)
    expect(validarPistas([])).toBeNull()
    expect(validarPistas([{ mid: '0', trackName: 'pantalla' }])).toBeNull()
    expect(validarPistas([{ mid: 'x', trackName: 'video' }])).toBeNull()
    expect(validarPistas([{ mid: '0', trackName: 'video' }, { mid: '0', trackName: 'audio' }])).toBeNull()
    expect(validarPistas('hola')).toBeNull()
  })
  it('sdp y uuid', () => {
    expect(esSdp(SDP)).toBe(true)
    expect(esSdp('hola')).toBe(false)
    expect(esSdp('v=0' + 'a'.repeat(70_000))).toBe(false)
    expect(esUuid('3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b')).toBe(true)
    expect(esUuid('1; drop table')).toBe(false)
  })
})

describe('manejador (procesar)', () => {
  const peticion = (cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
    new Request('https://x.supabase.co/functions/v1/directo', { method: 'POST', headers: { 'Content-Type': 'application/json', ...cabeceras }, body: JSON.stringify(cuerpo) })
  const UUID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b'

  it('sin secretos: sin_configurar (el cliente cae a PeerJS)', async () => {
    const r = await (await procesar(peticion({ accion: 'ver', directo: UUID }), {}, null)).json()
    expect(r).toMatchObject({ ok: false, codigo: 'sin_configurar' })
  })
  it('emitir sin sesión: no_autenticado', async () => {
    const db = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: { message: 'x' } }) } }
    const r = await (await procesar(peticion({ accion: 'emitir', sdp: SDP, pistas: [{ mid: '0', trackName: 'video' }] }, { authorization: 'Bearer malo' }), db, cfg(vi.fn()))).json()
    expect(r.codigo).toBe('no_autenticado')
  })
  it('emitir sin club Club Pro: no_elegible y no llama a Cloudflare', async () => {
    const f = vi.fn()
    const db = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) }, rpc: vi.fn().mockResolvedValue({ data: null }) }
    const r = await (await procesar(peticion({ accion: 'emitir', sdp: SDP, pistas: [{ mid: '0', trackName: 'video' }] }, { authorization: 'Bearer ok' }), db, cfg(f))).json()
    expect(r.codigo).toBe('no_elegible')
    expect(f).not.toHaveBeenCalled()
  })
  it('ver con el directo lleno o con cupo agotado: códigos claros y sin crear sesión de Cloudflare', async () => {
    for (const [codigo, esperado] of [['lleno', 'lleno'], ['cupo_mes', 'cupo_mes'], ['no_activo', 'no_activo']] as const) {
      const f = vi.fn()
      const db = { rpc: vi.fn().mockResolvedValue({ data: codigo, error: null }) }
      const r = await (await procesar(peticion({ accion: 'ver', directo: UUID }), db, cfg(f))).json()
      expect(r).toMatchObject({ ok: false, codigo: esperado })
      expect(f).not.toHaveBeenCalled()
    }
  })
  it('error de Cloudflare en ver: cf_error y se libera el hueco; la respuesta no contiene el token', async () => {
    const borrar = vi.fn()
    const encadenable = () => { const o: Record<string, unknown> = {}; o.eq = () => o; o.then = (res: (v: unknown) => void) => res({ error: null }); return o }
    const db = {
      rpc: vi.fn().mockResolvedValue({ data: 'ok', error: null }),
      from: vi.fn(() => ({
        select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { cf_session_id: 'E1', pistas: [{ mid: '0', trackName: 'video' }] } }) }) }),
        delete: () => { borrar(); return encadenable() },
      })),
    }
    const res = await procesar(peticion({ accion: 'ver', directo: UUID }), db, cfg(vi.fn().mockResolvedValue(respuesta({}, 500))))
    const texto = await res.text()
    expect(JSON.parse(texto)).toMatchObject({ ok: false, codigo: 'cf_error' })
    expect(texto).not.toContain('SECRETO')
    expect(borrar).toHaveBeenCalled()
  })
  it('ver correcto: devuelve la oferta de Cloudflare y un id de sesión propio (no el de Cloudflare)', async () => {
    const chain = () => { const o: Record<string, unknown> = {}; o.eq = () => o; o.then = (res: (v: unknown) => void) => res({ error: null }); return o }
    const db = {
      rpc: vi.fn().mockResolvedValue({ data: 'ok', error: null }),
      from: vi.fn(() => ({
        select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { cf_session_id: 'E1', pistas: [{ mid: '0', trackName: 'video' }, { mid: '1', trackName: 'audio' }] } }) }) }),
        update: () => chain(),
      })),
    }
    const f = vi.fn()
      .mockResolvedValueOnce(respuesta({ sessionId: 'VCF' }))
      .mockResolvedValueOnce(respuesta({ sessionDescription: { type: 'offer', sdp: 'OFERTA' }, tracks: [{ mid: '0', trackName: 'video' }, { mid: '1', trackName: 'audio' }] }))
    const r = await (await procesar(peticion({ accion: 'ver', directo: UUID }), db, cfg(f))).json()
    expect(r.ok).toBe(true)
    expect(r.sdp).toBe('OFERTA')
    expect(esUuid(r.sesion)).toBe(true)
    expect(JSON.stringify(r)).not.toContain('VCF')
    expect(JSON.parse(f.mock.calls[1][1].body).tracks).toEqual([{ location: 'remote', sessionId: 'E1', trackName: 'video' }, { location: 'remote', sessionId: 'E1', trackName: 'audio' }])
  })
  it('latido con cupo agotado avisa cupo_mes', async () => {
    const db = { rpc: vi.fn().mockResolvedValue({ data: 'cupo_mes', error: null }) }
    const r = await (await procesar(peticion({ accion: 'latido', directo: UUID, sesion: UUID }), db, cfg(vi.fn()))).json()
    expect(r).toMatchObject({ ok: false, codigo: 'cupo_mes' })
  })
  it('acción desconocida, método y CORS', async () => {
    expect((await (await procesar(peticion({ accion: 'x' }), {}, cfg(vi.fn()))).json()).codigo).toBe('peticion_invalida')
    const opt = await procesar(new Request('https://x', { method: 'OPTIONS', headers: { origin: 'https://javi0513.github.io' } }), {}, cfg(vi.fn()))
    expect(opt.status).toBe(204)
    expect(opt.headers.get('access-control-allow-origin')).toBe('https://javi0513.github.io')
  })
})
