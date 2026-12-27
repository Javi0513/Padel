#!/usr/bin/env python3
"""Reel de presentación: compone los fotogramas 1080x1920 a 30 fps (móvil con inclinación y movimiento de mano, punch-in en los toques,
subtítulos con «pop», tarjetas de cierre) con PIL + numpy y los codifica con ffmpeg (H.264 + AAC).

Uso: python3 reel_componer.py --guion reel_guion.json --escenas DIR --imagenes DIR --textos DIR --out reel.mp4 [--audio musica.wav] [--portada portada.jpg]
"""
import argparse, json, math, os, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H = 1080, 1920
CX, CY = 500, 835           # centro del móvil (centrado en la zona segura 40-960 px)
SW, SH = 780, 1688          # pantalla a resolución nativa (390x844 a 2x)
BZ = 22                     # grosor del marco
PAD = 100
PW, PH = SW + 2 * BZ, SH + 2 * BZ
LW, LH = PW + 2 * PAD, PH + 2 * PAD
S0 = 640 / SW               # escala del móvil en el vídeo (pantalla de 640 px de ancho)
CAP_X, CAP_BASE = 500, 1530  # subtítulos: centrados en la zona segura y por encima de los 380 px inferiores


def ease_out_back(u, s=1.9):
    u = min(1.0, max(0.0, u)) - 1
    return 1 + (s + 1) * u ** 3 + s * u ** 2


def rrect_mask(w, h, r):
    m = Image.new('L', (w, h), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), r, fill=255); return m


def capa_base():
    """Sombra + cuerpo del móvil (sin pantalla)."""
    capa = Image.new('RGBA', (LW, LH), (0, 0, 0, 0))
    sombra = Image.new('L', (LW, LH), 0)
    ImageDraw.Draw(sombra).rounded_rectangle((PAD, PAD + 36, PAD + PW, PAD + PH + 36), 120, fill=170)
    sombra = sombra.filter(ImageFilter.GaussianBlur(38))
    capa.paste(Image.new('RGBA', (LW, LH), (0, 0, 0, 255)), (0, 0), sombra)
    d = ImageDraw.Draw(capa)
    d.rounded_rectangle((PAD, PAD, PAD + PW - 1, PAD + PH - 1), 122, fill=(24, 25, 26, 255), outline=(78, 82, 80, 255), width=4)
    d.rounded_rectangle((PAD + 6, PAD + 6, PAD + PW - 7, PAD + PH - 7), 116, outline=(10, 10, 10, 255), width=3)
    for y0, y1 in ((330, 440), (520, 680)):                    # botones laterales
        d.rounded_rectangle((PAD - 7, PAD + y0, PAD, PAD + y1), 4, fill=(58, 60, 60, 255))
    d.rounded_rectangle((PAD + PW - 1, PAD + 480, PAD + PW + 6, PAD + 700), 4, fill=(58, 60, 60, 255))
    return capa


def fondo(variante):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    base = np.zeros((H, W, 3), np.float32) + np.array([5, 6, 5], np.float32)
    focos = {0: [(900, 260, 700, .20), (120, 1560, 620, .12)], 1: [(160, 380, 700, .18), (940, 1500, 640, .14)],
             2: [(540, 960, 900, .26)]}[variante]
    for fx, fy, r, a in focos:
        d = np.sqrt((x - fx) ** 2 + (y - fy) ** 2) / r
        k = np.clip(1 - d, 0, 1) ** 2 * a
        base += k[..., None] * (np.array([166, 248, 0], np.float32) - base)
    return Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))


class Reel:
    def __init__(self, a):
        self.g = json.load(open(a.guion))
        self.a = a
        self.B = 60 / self.g['bpm']; self.fps = self.g['fps']
        self.total = self.g['beats'] * self.B
        self.nframes = int(self.total * self.fps)
        self.base = capa_base()
        self.mask_pant = rrect_mask(SW, SH, 100)
        self.bg = [fondo(0), fondo(1), fondo(2)]
        self.cache = {}
        self.shots = []
        for i, s in enumerate(self.g['shots']):
            s = dict(s); s['t0'] = s['beat'] * self.B; s['t1'] = (s['beat'] + s['len']) * self.B; s['i'] = i
            if s['tipo'] == 'escena':
                s['info'] = json.load(open(os.path.join(a.escenas, s['fuente'], 'info.json')))
                s['toques'] = [t for t in ({'t': t['t'] - s['desde'], 'x': t['x'], 'y': t['y']} for t in s['info']['toques']) if -0.5 < t['t'] < s['len'] * self.B + 0.2]
            if s.get('sin_pulso'): s['toques'] = []   # sin punch-in en los toques (p. ej. el marcador de arriba no debe salir de plano)
            elif s['tipo'] == 'imagen':
                s['toques'] = s.get('toques', [])
            if s.get('texto'):
                s['cap'] = Image.open(os.path.join(a.textos, 'cap%02d.png' % i)).convert('RGBA')
            self.shots.append(s)
        self.cierres = {s['fuente']: Image.open(os.path.join(a.textos, s['fuente'] + '.png')).convert('RGBA') for s in self.shots if s['tipo'] == 'cierre'}

    # --- fotogramas de pantalla
    def pantalla(self, s, tau):
        if s['tipo'] == 'imagen':
            if s['fuente'] not in self.cache:
                self.cache[s['fuente']] = Image.open(os.path.join(self.a.imagenes, s['fuente'])).convert('RGB').resize((SW, SH), Image.LANCZOS)
            im = self.cache[s['fuente']].copy()
            d = ImageDraw.Draw(im, 'RGBA')
            for tq in s['toques']:
                self.anillo(d, tq['t'], tau, tq['x'] * 2, tq['y'] * 2)
            return im
        n = s['info']['fotogramas']
        k = min(n - 1, max(0, int(round((s['desde'] + tau) * 30))))
        ruta = os.path.join(self.a.escenas, s['fuente'], '%05d.jpg' % k)
        if self.cache.get('_ult') != ruta:
            self.cache['_ult'] = ruta; self.cache['_im'] = Image.open(ruta).convert('RGB')
        return self.cache['_im']

    @staticmethod
    def anillo(d, t_toque, tau, x, y):
        u = (tau - (t_toque - 0.35)) / 0.7
        if 0 <= u <= 1:
            r = 56 * (1.5 - 0.65 * u if u > 0.25 else 0.6 + 3.6 * u)
            a = int(255 * (1 if u < .5 else (1 - u) * 2))
            d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255, int(a * .35)), outline=(255, 255, 255, a), width=6)

    # --- movimiento del móvil
    def movimiento(self, s, t, tau):
        i = s['i']; ph = i * 1.7
        z0, z1 = s['zoom']; z = z0 + (z1 - z0) * min(1, tau / (s['len'] * self.B))
        giro = s['giro'] + 0.8 * math.sin(2 * math.pi * 0.55 * t + ph) + 0.35 * math.sin(2 * math.pi * 1.7 * t + ph * 2)
        dx = 9 * math.sin(2 * math.pi * 0.8 * t + ph) + 4 * math.sin(2 * math.pi * 2.3 * t + ph * 3)
        dy = 8 * math.sin(2 * math.pi * 0.65 * t + ph * 1.3) + 4 * math.sin(2 * math.pi * 2.9 * t + ph)
        fx, fy = s.get('foco', [195, 300])
        # punch-in en cada toque
        pulso = 0.0
        for tq in s.get('toques', []):
            u = tau - (tq['t'] - 0.25)
            p = 0.0 if u < 0 else (u / 0.14 if u < 0.14 else (1.0 if u < 0.7 else max(0.0, 1 - (u - 0.7) / 0.35)))
            p = p * p * (3 - 2 * p)
            if p > pulso: pulso = p; pfx, pfy = tq['x'], tq['y']
        if pulso > 0:
            z *= 1 + 0.12 * pulso
            fx = fx + (pfx - fx) * pulso; fy = fy + (pfy - fy) * pulso
        # «latigazo» al entrar en el plano
        if s['i'] > 0 and tau < 0.22:
            w = (1 - tau / 0.22) ** 2
            z *= 1 + 0.15 * w; giro += (3.8 if i % 2 else -3.8) * w; dx += (26 if i % 2 else -26) * w; dy += 18 * w
        return z, giro, dx, dy, (fx, fy)

    def movil(self, s, t, tau):
        z, giro, dx, dy, (fx, fy) = self.movimiento(s, t, tau)
        capa = self.base.copy()
        capa.paste(self.pantalla(s, tau), (PAD + BZ, PAD + BZ), self.mask_pant)
        th = math.radians(giro); c, sn = math.cos(th), math.sin(th)
        fox, foy = (2 * fx - SW / 2) * S0, (2 * fy - SH / 2) * S0     # foco (salida, relativo al centro del móvil)
        k = 1 / (z * S0)
        m00, m01, m10, m11 = c * k, sn * k, -sn * k, c * k
        p0x, p0y = LW / 2, PAD + PH / 2
        ox, oy = CX + dx, CY + dy
        e = 1 - 1 / z
        cx_ = p0x + fox * e / S0 - (m00 * ox + m01 * oy)
        cy_ = p0y + foy * e / S0 - (m10 * ox + m11 * oy)
        return capa.transform((W, H), Image.AFFINE, (m00, m01, cx_, m10, m11, cy_), resample=Image.BICUBIC)

    def subtitulo(self, s, tau, img):
        cap = s.get('cap')
        if cap is None: return
        u = (tau + 0.13) / 0.26 if s['i'] == 0 else (tau - 0.04) / 0.26   # el gancho ya se ve en el primer fotograma
        if u <= 0: return
        sc = 0.45 + 0.55 * ease_out_back(u)
        w, h = cap.size
        im = cap.resize((max(1, int(w * sc)), max(1, int(h * sc))), Image.BICUBIC)
        rot = (1.6 if s['i'] % 2 else -1.6) * (1 - min(1, u) * 0.3)
        im = im.rotate(rot, resample=Image.BICUBIC, expand=True)
        if u < 0.35:
            al = im.getchannel('A').point(lambda v: int(v * min(1, u / 0.35))); im.putalpha(al)
        img.alpha_composite(im, (int(CAP_X - im.width / 2), int(s.get('cap_base', CAP_BASE) - im.height)))

    def cierre(self, s, tau, img):
        carta = self.cierres[s['fuente']]
        u = tau / 0.3
        sc = (0.8 + 0.2 * ease_out_back(u)) * (1 + 0.03 * tau / (s['len'] * self.B))
        im = carta.resize((int(W * sc), int(H * sc)), Image.BICUBIC)
        if u < 0.5: im.putalpha(im.getchannel('A').point(lambda v: int(v * u * 2)))
        img.alpha_composite(im, (int(W / 2 - im.width / 2), int(H / 2 - im.height / 2)))

    def frame(self, n):
        t = n / self.fps
        s = next((x for x in reversed(self.shots) if t >= x['t0'] - 1e-6), self.shots[0])
        tau = t - s['t0']
        if s['tipo'] == 'cierre':
            img = self.bg[2].convert('RGBA'); self.cierre(s, tau, img)
        else:
            img = self.bg[s['i'] % 2].convert('RGBA')
            img.alpha_composite(self.movil(s, t, tau)); self.subtitulo(s, tau, img)
        if s['i'] > 0 and tau < 0.1:   # destello de corte
            fl = Image.new('RGBA', (W, H), (255, 255, 255, int(70 * (1 - tau / 0.1) ** 2))); img.alpha_composite(fl)
        return img.convert('RGB')

    def codificar(self, salida, audio=None):
        cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(self.fps), '-i', '-']
        if audio: cmd += ['-i', audio]
        cmd += ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-maxrate', '9M', '-bufsize', '18M', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-r', str(self.fps)]
        if audio: cmd += ['-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-t', f'{self.total:.3f}']
        else: cmd += ['-an']
        cmd += ['-movflags', '+faststart', salida]
        p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        for n in range(self.nframes):
            p.stdin.write(self.frame(n).tobytes())
            if n % 100 == 0: print('fotograma', n, '/', self.nframes, flush=True)
        p.stdin.close(); p.wait()

    def portada(self, salida):
        s = dict(self.shots[0]); s['zoom'] = [0.92, 0.92]; s['giro'] = -3.0; s['desde'] = 0.0; s['toques'] = []; s['foco'] = [195, 300]; s['i'] = 0
        # móvil algo más abajo para dejar sitio al título
        global CY
        CY0 = CY; CY = 1200
        img = self.bg[0].convert('RGBA'); img.alpha_composite(self.movil(s, 1.0, 0.0)); CY = CY0
        if os.path.exists(os.path.join(self.a.textos, 'portada.png')): img.alpha_composite(Image.open(os.path.join(self.a.textos, 'portada.png')).convert('RGBA'))
        img.convert('RGB').save(salida, quality=93)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    for n in ('guion', 'escenas', 'imagenes', 'textos'): ap.add_argument('--' + n, required=True)
    ap.add_argument('--out'); ap.add_argument('--audio'); ap.add_argument('--portada')
    ap.add_argument('--solo-fotograma', type=int, help='guarda un fotograma suelto (depuración)')
    a = ap.parse_args()
    r = Reel(a)
    if a.solo_fotograma is not None: r.frame(a.solo_fotograma).save(a.out)
    else:
        if a.portada: r.portada(a.portada)
        if a.out: r.codificar(a.out, a.audio)
