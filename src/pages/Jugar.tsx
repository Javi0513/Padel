import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Cabecera } from '../components/Comunes'
import { Tabs } from '../components/Tabs'
import { JugarCerca } from './JugarCerca'
import { JugarAbiertos } from './JugarAbiertos'
import { JugarEmparejar } from './JugarEmparejar'

type Tab = 'cerca' | 'abiertos' | 'emparejar'

export function Jugar() {
  const loc = useLocation()
  const [tab, setTab] = useState<Tab>((loc.state as { tab?: Tab } | null)?.tab ?? 'cerca')
  return (
    <>
      <Cabecera titulo="Jugar" />
      <div className="pagina">
        <Tabs<Tab>
          tabs={[{ id: 'cerca', label: 'Cerca de ti' }, { id: 'abiertos', label: 'Partidos abiertos' }, { id: 'emparejar', label: 'Emparejar' }]}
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
