// Flujo de torneos de la v0.9.0 (selector de formatos, abierto con parejas equilibradas, todos contra todos, cuadro y consolación)
// compartido por dossier/capturas.mjs y portfolio/capturas.mjs. `p` es una página móvil vertical con la sesión demo iniciada.
// `shot(p, nombre)` guarda cada captura. Devuelve el hash del torneo abierto (por si hace falta volver a él).
export async function flujoFormatos(p, base, shot) {
  const w = (n = 200) => p.waitForTimeout(n)
  const selFormato = () => p.locator('label.campo:has(> span:text-is("Formato")) select')
  const anadir = async (n) => {
    for (let i = 0; i < n; i++) {
      await p.getByRole('button', { name: 'Añadir jugador' }).click(); await w(80)
      await p.getByRole('button', { name: 'Añadir', exact: true }).click(); await w(80)
    }
  }
  const hoja = async (sets) => {
    const inputs = p.locator('[role=dialog] input[inputmode=numeric], .hoja input[inputmode=numeric]')
    const cols = (await inputs.count()) / 2
    for (let i = 0; i < sets.length; i++) { await inputs.nth(i).fill(String(sets[i][0])); await inputs.nth(cols + i).fill(String(sets[i][1])) }
    await p.getByRole('button', { name: 'Guardar resultado' }).click(); await w(150)
  }
  const sinAvisos = () => p.addStyleTag({ content: '.toasts{display:none!important}' })
  await sinAvisos()
  const arriba = async () => { await p.evaluate(() => window.scrollTo(0, 0)); await w(300) }
  const crear = async (nombre, formato, extra = async () => {}) => {
    await p.goto(base + '#/torneos'); await w(500)
    await p.getByRole('button', { name: '+ Crear' }).click(); await w(300)
    await p.getByLabel('Nombre').fill(nombre)
    await selFormato().selectOption(formato); await w(200)
    await extra()
    await p.getByRole('button', { name: 'Crear torneo' }).click(); await w(900)
  }

  // Selector con todos los formatos a la vista (se despliega la lista nativa)
  await p.goto(base + '#/torneos'); await w(500)
  await p.getByRole('button', { name: '+ Crear' }).click(); await w(300)
  await p.getByLabel('Nombre').fill('Abierto de diciembre')
  await selFormato().selectOption('abierto'); await selFormato().evaluate((e) => { e.size = 10 }); await w(300)
  await shot(p, 'selector-formatos')
  await p.reload(); await w(500); await sinAvisos()

  // Abierto: 10 jugadores sueltos -> parejas equilibradas -> todos contra todos -> cuadro final
  await crear('Abierto de diciembre', 'abierto', async () => { await p.getByLabel('Pasan al cuadro final').selectOption('4') })
  const hash = await p.evaluate(() => location.hash)
  await anadir(10)
  await p.getByRole('button', { name: 'Formar parejas equilibradas' }).click(); await w(500)
  await arriba(); await shot(p, 'parejas-equilibradas')
  await p.getByRole('button', { name: 'Cerrar inscripción e iniciar torneo' }).click(); await w(500)
  await p.getByRole('tab', { name: 'Todos contra todos' }).click(); await w(300)
  let n = 0
  while (n < 7 && await p.locator('.fila-main strong', { hasText: 'Añadir' }).count()) {
    await p.locator('.fila-main', { has: p.locator('strong', { hasText: 'Añadir' }) }).first().click(); await w(100)
    await hoja(n++ % 3 === 2 ? [[3, 6], [4, 6]] : [[6, 3], [6, 4]])
  }
  await arriba(); await shot(p, 'todos-contra-todos')
  while (await p.locator('.fila-main strong', { hasText: 'Añadir' }).count()) {
    await p.locator('.fila-main', { has: p.locator('strong', { hasText: 'Añadir' }) }).first().click(); await w(100)
    await hoja([[6, 3], [6, 4]])
  }
  await p.getByRole('tab', { name: 'Cuadro final' }).click(); await w(300)
  await p.getByRole('button', { name: 'Generar cuadro final' }).click(); await w(500)
  await p.getByRole('button', { name: 'Ajustar' }).click(); await w(400)
  await arriba(); await shot(p, 'cuadro-movil')

  // Eliminatoria con consolación: 6 parejas, primera ronda jugada
  await crear('Consolación de diciembre', 'consolacion')
  await anadir(12)
  await p.getByRole('button', { name: 'Cerrar inscripción e iniciar torneo' }).click(); await w(500)
  let k = 0
  while (k < 4 && await p.locator('.cs-caja.pend:not([disabled])').count()) {
    await p.locator('.cs-caja.pend:not([disabled])').first().click(); await w(100)
    await hoja(k++ % 2 ? [[3, 6], [4, 6]] : [[6, 3], [6, 4]])
  }
  await p.getByRole('tab', { name: 'Consolación' }).click(); await w(400)
  await p.getByRole('button', { name: 'Ajustar' }).click(); await w(400)
  await arriba(); await shot(p, 'consolacion')
  // Misma consolación en tableta (1180x820): se recorta el cuadro (principal y consolación) para verlo entero
  const vp = p.viewportSize()
  await p.setViewportSize({ width: 1180, height: 820 }); await w(700)
  const tarjetaCuadro = () => p.locator('.cs').first().locator('xpath=ancestor::*[contains(@class,"tarjeta")][1]')
  await arriba(); await shot(p, 'consolacion-tableta', tarjetaCuadro())
  await p.getByRole('tab', { name: 'Principal' }).click(); await w(500)
  await arriba(); await shot(p, 'consolacion-principal-tableta', tarjetaCuadro())
  await p.setViewportSize(vp); await w(300)
  return hash
}
