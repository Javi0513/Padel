#!/usr/bin/env python3
"""Pista original del reel de presentación de Palazo, sintetizada con numpy/scipy (sin muestras ni música de terceros).

128 BPM, La menor (Am - F - C - G). Kick de 4 por 4, palmas, hi-hats, bajo con sidechain, lead «tresillo», risers antes del gancho,
del drop (compás 7) y del cierre, golpes de pala al inicio y SFX (whoosh en cada corte, «pop» al aparecer cada texto, tic al pulsar).
Los tiempos salen de reel_guion.json para que cada corte caiga en un golpe del beat.

Uso: python3 musica.py --guion reel_guion.json --escenas DIR_ESCENAS --out reel-presentacion.wav [--sfx-out solo-efectos.wav]
Salida: WAV 44,1 kHz 16 bit estéreo, normalizado a -14 LUFS (ffmpeg loudnorm, 2 pasadas) con pico real <= -1,5 dBTP.
"""
import argparse, json, os, subprocess, sys, tempfile, wave
import numpy as np
from scipy import signal

SR = 44100
rng = np.random.default_rng(20261210)


def midi(n): return 440.0 * 2 ** ((n - 69) / 12)


def sos(kind, f, order=2):
    return signal.butter(order, f, btype=kind, fs=SR, output='sos')


def lp(x, f, o=2): return signal.sosfilt(sos('low', f, o), x)
def hp(x, f, o=2): return signal.sosfilt(sos('high', f, o), x)
def bp(x, f1, f2, o=2): return signal.sosfilt(sos('band', [f1, f2], o), x)


def env_exp(n, tau): return np.exp(-np.arange(n) / (tau * SR))


class Mix:
    def __init__(self, seconds):
        self.n = int(seconds * SR)
        self.buf = np.zeros((self.n, 2))

    def add(self, sig, t0, gain=1.0, pan=0.0):
        i = int(round(t0 * SR))
        if i >= self.n or i + len(sig) <= 0: return
        a = max(0, -i); b = min(len(sig), self.n - i)
        s = sig[a:b] * gain
        l = np.cos((pan + 1) * np.pi / 4); r = np.sin((pan + 1) * np.pi / 4)
        self.buf[i + a:i + b, 0] += s * l * np.sqrt(2)
        self.buf[i + a:i + b, 1] += s * r * np.sqrt(2)


# ---------------------------------------------------------------- instrumentos
def kick():
    n = int(0.42 * SR); t = np.arange(n) / SR
    f = 46 + 130 * np.exp(-t / 0.028)
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) * np.exp(-t / 0.16)
    x += 0.5 * np.sin(2 * np.pi * 48 * t) * np.exp(-t / 0.3)
    x += hp(rng.standard_normal(n), 2500) * np.exp(-t / 0.004) * 0.35
    return np.tanh(x * 1.6) * 0.95


def clap():
    n = int(0.3 * SR); x = np.zeros(n)
    base = bp(rng.standard_normal(n), 900, 3800)
    for d in (0.0, 0.011, 0.022):
        i = int(d * SR); x[i:] += base[:n - i] * np.exp(-np.arange(n - i) / (0.004 * SR))
    x += base * np.exp(-np.arange(n) / (0.07 * SR)) * 0.8
    return x * 0.8


def snare():
    n = int(0.3 * SR); t = np.arange(n) / SR
    body = np.sin(2 * np.pi * (185 + 60 * np.exp(-t / 0.02)) * t) * np.exp(-t / 0.07) * 0.6
    nz = hp(rng.standard_normal(n), 1500) * np.exp(-t / 0.09)
    return (body + nz * 0.7) * 0.8


def hat(dur=0.05, bright=7000):
    n = int(dur * SR + 1)
    return hp(rng.standard_normal(n), bright, 3) * env_exp(n, dur / 4) * 0.5


def crash(dur=1.6):
    n = int(dur * SR)
    x = hp(rng.standard_normal(n), 3000, 2) + 0.4 * hp(rng.standard_normal(n), 7000, 2)
    return x * (np.exp(-np.arange(n) / (0.42 * SR))) * 0.35


def boom(dur=0.9):
    n = int(dur * SR); t = np.arange(n) / SR
    x = np.sin(2 * np.pi * np.cumsum(np.maximum(34, 90 * np.exp(-t / 0.18))) / SR) * np.exp(-t / 0.45)
    return np.tanh(x * 1.8) * 0.9


def pala():
    """Golpe de pala (idea de src/lib/sonidoInicio.ts): transitorio de ruido + tono corto 880->420 Hz."""
    n = int(0.16 * SR); t = np.arange(n) / SR
    tr = hp(rng.standard_normal(n), 1800) * np.exp(-t / 0.01) * 0.9
    to = np.sin(2 * np.pi * np.cumsum(420 + 460 * np.exp(-t / 0.03)) / SR) * np.exp(-t / 0.035) * 0.85
    return tr + to


def whoosh(dur=0.34):
    """Ruido que sube de grave a agudo y se corta al llegar al corte."""
    n = int(dur * SR); t = np.linspace(0, 1, n)
    nz = rng.standard_normal(n)
    lo, mi, hi = bp(nz, 250, 900), bp(nz, 900, 2800), bp(nz, 2800, 9000)
    g_lo = np.clip(1 - t * 1.6, 0, 1); g_hi = np.clip(t * 1.6 - 0.4, 0, 1); g_mi = 1 - np.abs(t - 0.5) * 1.5
    x = lo * g_lo + mi * np.clip(g_mi, 0, 1) + hi * g_hi
    return x * (t ** 2.2) * (1 - t) ** 0.35 * 0.55


def riser(dur):
    n = int(dur * SR); t = np.linspace(0, 1, n)
    nz = rng.standard_normal(n)
    out = np.zeros(n)
    for f1, f2 in ((200, 700), (700, 2000), (2000, 5000), (5000, 12000)):
        band = bp(nz, f1, min(f2, SR / 2 - 100))
        centro = (f1 / 200) ** 0.0
        out += band * np.clip(t * 4 - np.log2(f1 / 200) * 0.7 + 0.6, 0, 1)
    ph = 2 * np.pi * np.cumsum(180 * (12 ** t)) / SR
    out = out * 0.5 + np.sin(ph) * 0.25 * t
    return out * (t ** 1.6) * 0.8


def pop():
    n = int(0.09 * SR); t = np.arange(n) / SR
    return np.sin(2 * np.pi * np.cumsum(520 + 700 * np.exp(-t / 0.012)) / SR) * np.exp(-t / 0.022) * 0.6


def tic():
    n = int(0.05 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * 1500 * t) * np.exp(-t / 0.006) + hp(rng.standard_normal(n), 3000) * np.exp(-t / 0.004) * 0.4) * 0.4


def saw(f, n, detune_cents=(0,)):
    t = np.arange(n) / SR; x = np.zeros(n)
    for c in detune_cents:
        ff = f * 2 ** (c / 1200); x += 2 * ((t * ff + rng.random()) % 1.0) - 1
    return x / len(detune_cents)


def pluck(note, dur, cutoff=3200):
    n = int(dur * SR); f = midi(note)
    x = saw(f, n, (-9, 0, 9)) + 0.5 * saw(f * 2, n, (-5, 5)) * 0.5
    x = lp(x, cutoff, 2)
    t = np.arange(n) / SR
    return x * np.exp(-t / (dur * 0.42)) * np.minimum(1, t / 0.004) * 0.55


def bajo(note, dur):
    n = int(dur * SR); f = midi(note); t = np.arange(n) / SR
    x = lp(saw(f, n, (0,)), 520, 2) * 0.7 + np.sin(2 * np.pi * f * t) * 0.9
    return np.tanh(x * 1.3) * np.minimum(1, t / 0.004) * np.minimum(1, (dur - t) / 0.02) * 0.8


# ---------------------------------------------------------------- composición
ACORDES = [  # (nota raíz del bajo, tríada del lead)
    (33, [69, 72, 76]),  # Am
    (29, [65, 69, 72]),  # F
    (36, [72, 76, 79]),  # C
    (31, [67, 71, 74]),  # G
]
TRESILLO = [0, 3, 6, 8, 11, 14]       # pasos de semicorchea
LEAD_IDX = [2, 2, 1, 2, 3, 1]          # E5 E5 C5 E5 A5 C5 (en Am)
BAJO_PASOS = [(0, 0), (3, 0), (6, 12), (8, 0), (11, 0), (14, 12)]


def componer(g):
    """Devuelve (percusión, tonal, instantes de kick, duración). El sidechain solo agacha el bus tonal."""
    B = 60 / g['bpm']; S = B / 4
    total = g['beats'] * B
    perc, tono = Mix(total + 0.8), Mix(total + 0.8)
    kicks = []
    drop, fin = g['drop_beat'], g['beats']
    r0, r1 = g['riser_final']

    def tb(b): return b * B
    K, CL, SN = kick(), clap(), snare()

    def seccion(b):
        if b < 4: return 'intro'
        if b < 8: return 'groove'
        if b < 16: return 'lead1'
        if b < drop: return 'build'
        if b < r0: return 'drop'
        if b < r1: return 'riser'
        return 'final'

    for b in range(fin):
        sec, bar = seccion(b), b // 4
        # kick de 4 por 4 (calla un pulso antes del drop y del cierre para que el golpe pegue)
        hay_kick = sec != 'intro' or b == 3
        if b in (drop - 1, r1 - 1): hay_kick = False
        if hay_kick: perc.add(K, tb(b), 1.0); kicks.append(tb(b))
        # palmas (y caja en el drop) en los pulsos 2 y 4
        if b % 2 == 1 and sec in ('lead1', 'build', 'drop', 'riser', 'final') and b < drop - 2 or (b % 2 == 1 and sec in ('drop', 'riser', 'final') and b not in (r1 - 1,)):
            perc.add(CL, tb(b), 0.85 if sec == 'drop' else 0.65, 0.05)
            if sec == 'drop': perc.add(SN, tb(b), 0.3)
        # hi-hats: abierto en el contratiempo, cerrados en corcheas y, en la zona intensa, en semicorcheas
        if sec != 'intro':
            for q in range(4):
                t = tb(b) + q * S
                if q == 2: perc.add(hat(0.16, 5500), t, 0.5, 0.25)
                elif q == 0: perc.add(hat(0.03), t, 0.3, -0.1)
                elif sec in ('build', 'drop', 'riser'): perc.add(hat(0.03), t, 0.22, -0.2 if q == 1 else 0.2)
        # redoble de caja: corcheas en el penúltimo pulso y semicorcheas en el último, antes del drop y del cierre
        for meta in (drop, r1):
            if b in (meta - 2, meta - 1):
                n_div = 2 if b == meta - 2 else 4
                for q in range(n_div):
                    perc.add(SN, tb(b) + q * B / n_div, 0.3 + 0.15 * q / n_div + (0.2 if b == meta - 1 else 0))
        # bajo y lead, un compás cada vez (al principio de cada compás)
        if b % 4 == 0 and sec in ('groove', 'lead1', 'build', 'drop', 'riser', 'final'):
            nota_bajo, triada = ACORDES[bar % 4]
            for paso, octv in BAJO_PASOS:
                tono.add(bajo(nota_bajo + octv, 0.2), tb(b) + paso * S, 0.95 if sec in ('drop', 'final') else 0.7)
            if sec != 'groove':
                vol = {'lead1': 0.4, 'build': 0.55, 'drop': 0.8, 'riser': 0.6, 'final': 0.75}[sec]
                if sec == 'build' and b >= drop - 4: vol = 0.3   # el último compás antes del drop, más flojo
                for k, paso in enumerate(TRESILLO):
                    idx = LEAD_IDX[k]
                    nota = triada[idx] if idx < 3 else triada[0] + 12
                    if sec == 'drop' and bar % 2 == 1 and k % 2 == 1: nota += 12  # en el drop, saltos de octava
                    t = tb(b) + paso * S
                    p = pluck(nota, 0.34, 3800 if sec in ('drop', 'final') else 2300)
                    tono.add(p, t, vol, -0.25 + 0.1 * k / 3)
                    tono.add(p, t + 3 * S, vol * 0.3, 0.45)               # eco de corchea con puntillo
                    if sec == 'drop': tono.add(pluck(nota - 12, 0.3, 1200), t, vol * 0.45, 0.0)
    # efectos de estructura
    perc.add(pala(), 0.0, 1.0); perc.add(boom(0.6), 0.0, 0.7); kicks.append(0.0)
    tono.add(riser(tb(4)), 0.0, 0.5)                                       # riser del gancho (compás 1)
    perc.add(crash(1.8), tb(4), 0.7); perc.add(boom(), tb(4), 0.8)
    tono.add(riser(tb(drop - 16 + 8)), tb(16), 0.55)                       # build hacia el drop
    perc.add(crash(2.4), tb(drop), 1.0); perc.add(boom(1.1), tb(drop), 1.0); kicks.append(tb(drop))
    perc.add(crash(1.8), tb(40), 0.6)
    tono.add(riser(tb(r1 - r0)), tb(r0), 0.6)                              # riser del cierre
    perc.add(crash(2.4), tb(r1), 0.95); perc.add(boom(1.0), tb(r1), 0.95); kicks.append(tb(r1))
    perc.add(crash(2.0), tb(r1 + 3), 0.8); perc.add(boom(0.9), tb(r1 + 3), 0.8)   # CTA final (compás 17)
    return perc, tono, kicks, total


def sidechain(n, kicks, prof=0.6):
    duck = np.ones(n)
    d = 1 - prof * np.exp(-np.arange(int(0.28 * SR)) / (0.07 * SR))
    for t in kicks:
        i = int(t * SR); j = min(n, i + len(d)); duck[i:j] = np.minimum(duck[i:j], d[:j - i])
    return duck


def sfx(g, escenas_dir):
    B = 60 / g['bpm']
    s = Mix(g['beats'] * B + 0.8)
    for i, sh in enumerate(g['shots']):
        t0 = sh['beat'] * B
        if i > 0: s.add(whoosh(), t0 - 0.30, 0.8, -0.3 if i % 2 else 0.3)
        if sh.get('texto') or sh['tipo'] == 'cierre': s.add(pop(), t0 + 0.04, 0.8, 0.0)
        toques = []
        if sh['tipo'] == 'imagen': toques = [t['t'] for t in sh.get('toques', [])]
        elif sh['tipo'] == 'escena':
            ruta = os.path.join(escenas_dir, sh['fuente'], 'info.json')
            if os.path.exists(ruta):
                for t in json.load(open(ruta))['toques']:
                    tt = t['t'] - sh['desde']
                    if 0 <= tt < sh['len'] * B: toques.append(tt)
        for tt in toques: s.add(tic(), t0 + tt, 0.9)
    return s


def a_wav(buf, ruta):
    x = np.clip(buf, -1, 1)
    pcm = (x * 32767).astype('<i2')
    with wave.open(ruta, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())


def loudnorm_medir(ruta, objetivo=-14.0, tp=-1.5):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', ruta, '-af', f'loudnorm=I={objetivo}:TP={tp}:LRA=11:print_format=json', '-f', 'null', '-'],
                       capture_output=True, text=True)
    j = r.stderr[r.stderr.rindex('{'):r.stderr.rindex('}') + 1]
    return json.loads(j)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--guion', required=True); ap.add_argument('--escenas', default='')
    ap.add_argument('--out', required=True); ap.add_argument('--sfx-out')
    a = ap.parse_args()
    g = json.load(open(a.guion))
    perc, tono, kicks, total = componer(g)
    musica = perc.buf + tono.buf * sidechain(tono.n, kicks)[:, None]
    # contraste de dinámica: intro y groove más suaves, build intermedio, drop a tope
    B = 60 / g['bpm']; curva = np.ones(musica.shape[0])
    for b0, b1, v in ((4, 16, 0.72), (16, g['drop_beat'], 0.85), (g['riser_final'][1], g['beats'], 0.92)):
        curva[int(b0 * B * SR):int(b1 * B * SR)] = v
    curva = np.convolve(curva, np.ones(900) / 900, mode='same')
    musica = musica * curva[:, None]
    fx = sfx(g, a.escenas)
    mezcla = musica * 0.9 + fx.buf * 0.8
    # limitador suave (tanh) y fundido final
    mezcla = np.tanh(mezcla * 0.9) / np.tanh(0.9)
    n_vid = int(total * SR)
    mezcla = mezcla[:n_vid]; fin_fade = int(0.5 * SR); mezcla[-fin_fade:] *= np.linspace(1, 0, fin_fade)[:, None]
    fx_solo = fx.buf[:n_vid] * 0.8
    tmp = tempfile.mkdtemp()
    crudo = os.path.join(tmp, 'crudo.wav'); a_wav(mezcla / max(1e-9, np.abs(mezcla).max()) * 0.8, crudo)
    # normalización a -14 LUFS en dos pasadas
    ms = loudnorm_medir(crudo)
    af = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={ms['input_i']}:measured_TP={ms['input_tp']}:measured_LRA={ms['input_lra']}:"
          f"measured_thresh={ms['input_thresh']}:offset={ms['target_offset']}:linear=true:print_format=summary")
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', crudo, '-af', af, '-ar', str(SR), '-c:a', 'pcm_s16le', a.out], check=True)
    print('música ->', a.out, 'duración %.2f s' % (n_vid / SR))
    if a.sfx_out:
        # solo efectos, con la misma ganancia que la mezcla completa (para la versión «sin música»)
        gan = 10 ** ((-14.0 - float(ms['input_i'])) / 20) * 0.8 / max(1e-9, np.abs(mezcla).max())
        a_wav(np.clip(fx_solo * gan, -1, 1), a.sfx_out)
        print('solo efectos ->', a.sfx_out)


if __name__ == '__main__':
    main()
