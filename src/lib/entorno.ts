/**
 * Entorno de la demo pública (https://javi0513.github.io/Padel/demo/). Se activa al compilar con
 * `--mode demo-publica` (.env.demo-publica: VITE_DEMO_PUBLICA=1). Es distinta del modo `demo` de las capturas:
 * aquí además hay sesión automática, franja superior, sin administración y un almacenamiento propio.
 *
 * La demo comparte origen (javi0513.github.io) con la app real, así que NUNCA debe leer ni escribir sus claves:
 * todas pasan por `clave()`, que en la demo les antepone `palazo-demo.`.
 */
export const DEMO_PUBLICA: boolean = import.meta.env.VITE_DEMO_PUBLICA === '1'

export const PREFIJO_DEMO = 'palazo-demo.'

/** Versión pura (testeable): con `demo` antepone el prefijo de la demo. */
export const claveDe = (c: string, demo: boolean): string => (demo ? PREFIJO_DEMO + c : c)

/** Clave de localStorage/sessionStorage de esta compilación (real o demo pública). */
export const clave = (c: string): string => claveDe(c, DEMO_PUBLICA)

/** ¿Es una clave de la demo pública? */
export const esClaveDemo = (k: string): boolean => k.startsWith(PREFIJO_DEMO)

/** Enlace (relativo, funciona en producción y en pruebas) a la app real, abriendo el registro. */
export const ENLACE_REGISTRO = '../#/registro'
/** Enlace (relativo) a la demo desde la app real (/Padel/ → /Padel/demo/). */
export const ENLACE_DEMO = 'demo/'

/** Borra solo las claves de la demo pública (local y de sesión). No toca nada de la app real. */
export function borrarDatosDemo(almacenes: Storage[] = [globalThis.localStorage, globalThis.sessionStorage]): void {
  for (const a of almacenes) {
    try {
      const claves: string[] = []
      for (let i = 0; i < a.length; i++) { const k = a.key(i); if (k && esClaveDemo(k)) claves.push(k) }
      claves.forEach((k) => a.removeItem(k))
    } catch { /* sin almacenamiento */ }
  }
}
