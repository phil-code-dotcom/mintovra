import type { Report } from '../lib/types'
import { DataSourceAttribution } from './DataSourceAttribution'

type Evidence = Report['findings'][number]['evidence'][number]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function formatLabel(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function EvidenceValueView({ value, unit }: { value: unknown; unit?: string }) {
  if (value === null || value === undefined) return <span className="evidence-unknown">Not reported</span>
  if (typeof value === 'boolean') return <span>{value ? 'Yes' : 'No'}</span>
  if (typeof value === 'number') {
    return <span>{value.toLocaleString()} {unit}</span>
  }
  if (typeof value === 'string') return <code className="evidence-value-string">{value}</code>
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="evidence-unknown">No entries returned</span>
    return (
      <ul className="evidence-value-list">
        {value.map((item, index) => <li key={index}><EvidenceValueView value={item} /></li>)}
      </ul>
    )
  }
  if (isRecord(value)) {
    const entries = Object.entries(value)
    if (entries.length === 0) return <span className="evidence-unknown">No details reported</span>
    return (
      <dl className="evidence-value-object">
        {entries.map(([key, item]) => (
          <div key={key}>
            <dt>{formatLabel(key)}</dt>
            <dd><EvidenceValueView value={item} /></dd>
          </div>
        ))}
      </dl>
    )
  }
  return <span className="evidence-unknown">Unsupported evidence value</span>
}

export function EvidenceRenderer({ evidence }: { evidence: Evidence[] }) {
  if (evidence.length === 0) return <p className="evidence-unknown">No supporting evidence was returned.</p>
  return (
    <ul className="structured-evidence">
      {evidence.map((item, index) => (
        <li key={`${item.source}-${item.identifier}-${index}`}>
          <div className="structured-evidence-heading">
            <strong>{formatLabel(item.identifier)}</strong>
            <span><DataSourceAttribution source={item.source} /> · Observed {new Date(item.timestamp).toLocaleString()}</span>
          </div>
          <p>{item.description}</p>
          {item.value !== undefined && <EvidenceValueView value={item.value} unit={item.unit} />}
        </li>
      ))}
    </ul>
  )
}
