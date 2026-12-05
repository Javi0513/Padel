/** Comparte (o copia) el enlace de la app para invitar a otros jugadores. */
export async function compartirApp(texto = 'Juega al pádel conmigo en Palazo'): Promise<'compartido' | 'copiado' | 'error'> {
  const url = `${window.location.origin}${window.location.pathname}`
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share({ title: 'Palazo', text: texto, url })
      return 'compartido'
    }
    await navigator.clipboard.writeText(url)
    return 'copiado'
  } catch {
    return 'error'
  }
}
