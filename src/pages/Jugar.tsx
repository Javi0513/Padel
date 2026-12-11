import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useClubesDisponible } from '../data/clubes'
import { Icono } from '../components/Icono'
import { Cabecera } from '../components/Comunes'
import { Tabs } from '../components/Tabs'
import { JugarCerca } from './JugarCerca'
import { JugarAbiertos } from './JugarAbiertos'
import { JugarEmparejar } from './JugarEmparejar'

type Tab = 'cerca' | 'abiertos' | 'emparejar'

export function Jugar() {
  const loc = useLocation()
  const clubesOk = useClubesDisponible()
  const [tab, setTab] = useState<Tab>((loc.state as { tab?: Tab } | null)?.tab ?? 'cerca')
  return (
    <>
      <Cabecera titulo="Jugar" accion={clubesOk ? <Link className="btn sec peq" to="/clubes" data-tour="jugar-clubes"><Icono n="pin" size={16} /> Clubes</Link> : undefined} />
      <div className="pagina">
        <Tabs<Tab>
          tabs={[{ id: 'cerca', label: 'Cerca de ti', tour: 'jugar-tab-cerca' }, { id: 'abiertos', label: 'Partidos abiertos', tour: 'jugar-tab-abiertos' }, { id: 'emparejar', label: 'Emparejar', tour: 'jugar-tab-emparejar' }]}
          value={tab}
          onChange={setTab}
        />
        {tab === 'cerca' && <JugarCerca />}
        {tab === 'abiertos' && <JugarAbiertos />}
        {tab === 'emparejar' && <JugarEmparejar />}
      </div>
    </>
  )
}
