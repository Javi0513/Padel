interface Props<T extends string> {
  tabs: { id: T; label: string; tour?: string }[]
  value: T
  onChange: (id: T) => void
}

export function Tabs<T extends string>({ tabs, value, onChange }: Props<T>) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === value} className={t.id === value ? 'activa' : ''} onClick={() => onChange(t.id)} data-tour={t.tour}>
          {t.label}
        </button>
      ))}
    </div>
  )
}
