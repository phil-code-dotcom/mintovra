import { useQuery } from '@tanstack/react-query'
import { Activity, ArrowLeft, BarChart3, Database, Droplets, Users } from 'lucide-react'
import { NavLink, useParams } from 'react-router-dom'
import { getInvestigationAnalytics } from '../lib/api'
import type { Analytics } from '../lib/types'
import { EvidenceValueView } from '../components/EvidenceRenderer'
import { DataSourceAttribution } from '../components/DataSourceAttribution'

type DataRecord = Record<string, unknown>

function isRecord(value: unknown): value is DataRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asArray(value: unknown): DataRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}

function text(value: unknown, fallback = 'Not available'): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback
}

function number(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function money(value: unknown): string {
  const amount = number(value)
  return amount === null ? 'Not reported' : amount.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: amount < 1 ? 8 : 2 })
}

function displayTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleString()
}

function getObservation(data: Analytics | undefined, kind: string): Analytics['observations'][number] | undefined {
  return data?.observations.find((observation) => observation.kind === kind)
}

function Section({ title, icon, source, observedAt, children }: {
  title: string
  icon: React.ReactNode
  source?: string
  observedAt?: string
  children: React.ReactNode
}) {
  return (
    <section className="analytics-section card">
      <div className="analytics-section-heading">
        <span className="analytics-section-icon">{icon}</span>
        <div><h2>{title}</h2><p>{source ? <DataSourceAttribution source={source} /> : 'No source observation returned'}{observedAt ? ` · Observed ${displayTime(observedAt)}` : ''}</p></div>
      </div>
      {children}
    </section>
  )
}

function Metric({ label, value, unit }: { label: string; value: unknown; unit?: string }) {
  return <div className="analytics-metric"><span>{label}</span><strong>{typeof value === 'number' && unit === 'USD' ? money(value) : <EvidenceValueView value={value} unit={unit} />}</strong></div>
}

function PriceChart({ rows }: { rows: DataRecord[] }) {
  const points = rows.flatMap((row) => {
    const close = number(row.close)
    return close === null ? [] : [{ close, timestamp: text(row.timestamp, '') }]
  }).sort((a, b) => a.timestamp.localeCompare(b.timestamp))
  if (points.length < 2) return <p className="analytics-empty">Not enough historical bars were returned to draw a price chart.</p>
  const width = 760
  const height = 220
  const padding = 12
  const values = points.map((point) => point.close)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const coordinates = points.map((point, index) => {
    const x = padding + (index / (points.length - 1)) * (width - padding * 2)
    const y = height - padding - ((point.close - min) / range) * (height - padding * 2)
    return `${x},${y}`
  }).join(' ')
  return (
    <div className="price-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Price history from ${points.length} observed bars`}>
        <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} />
        <polyline points={coordinates} />
      </svg>
      <div className="chart-range"><span>Low {money(min)}</span><span>{points.length} observed bars</span><span>High {money(max)}</span></div>
    </div>
  )
}

function ObservationTable({ rows, columns }: { rows: DataRecord[]; columns: Array<{ key: string; label: string; unit?: string }> }) {
  if (rows.length === 0) return <p className="analytics-empty">This scan has no observations for this section.</p>
  return (
    <div className="analytics-table-wrap">
      <table className="analytics-table">
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={String(row.signature ?? row.poolAddress ?? row.wallet ?? index)}>
              {columns.map((column) => {
                const value = row[column.key]
                return (
                  <td key={column.key}>
                    {column.key === 'provider' && typeof value === 'string'
                      ? <DataSourceAttribution source={value} />
                      : <EvidenceValueView value={value} unit={column.unit} />}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function AnalyticsContent({ analytics }: { analytics: Analytics }) {
  const marketObservation = getObservation(analytics, 'market')
  const market = isRecord(marketObservation?.data) ? marketObservation.data : {}
  const poolObservation = getObservation(analytics, 'pools')
  const tradeObservation = getObservation(analytics, 'trades')
  const holderObservation = getObservation(analytics, 'holders')
  const ohlcvObservation = getObservation(analytics, 'ohlcv')
  const controlsObservation = getObservation(analytics, 'token_controls')
  const creatorObservation = getObservation(analytics, 'creator')
  const controls = isRecord(controlsObservation?.data) ? controlsObservation.data : {}
  const creator = isRecord(creatorObservation?.data) ? creatorObservation.data : {}
  const pools = asArray(poolObservation?.data)
  const trades = asArray(tradeObservation?.data)
  const holders = asArray(holderObservation?.data)
  const candles = asArray(ohlcvObservation?.data)

  return (
    <div className="analytics-sections">
      <Section title="Market overview" icon={<Activity size={18} />} source={marketObservation?.provider} observedAt={marketObservation?.observedAt}>
        {marketObservation ? (
          <div className="analytics-metrics-grid">
            <Metric label="Price" value={market.priceUsd} unit="USD" />
            <Metric label="Market cap" value={market.marketCapUsd} unit="USD" />
            <Metric label="Fully diluted value" value={market.fdvUsd} unit="USD" />
            <Metric label="24h volume" value={market.volume24hUsd} unit="USD" />
            <Metric label="Observed total liquidity" value={market.liquidityUsd} unit="USD" />
            <Metric label="24h price change" value={market.priceChange24h} unit="%" />
          </div>
        ) : <p className="analytics-empty">Market data was not returned for this investigation.</p>}
      </Section>

      <Section title="Price analytics" icon={<BarChart3 size={18} />} source={ohlcvObservation?.provider} observedAt={ohlcvObservation?.observedAt}>
        {ohlcvObservation ? (
          <>
            <PriceChart rows={candles} />
            <ObservationTable rows={candles.slice(-12).reverse()} columns={[
              { key: 'timestamp', label: 'Observed period' },
              { key: 'open', label: 'Open' },
              { key: 'high', label: 'High' },
              { key: 'low', label: 'Low' },
              { key: 'close', label: 'Close' },
              { key: 'volume', label: 'Volume' },
            ]} />
          </>
        ) : <p className="analytics-empty">Historical bars are not available in this scan. Deep scans currently request hourly bars when the provider supplies a pool.</p>}
      </Section>

      <Section title="Liquidity and pools" icon={<Droplets size={18} />} source={poolObservation?.provider} observedAt={poolObservation?.observedAt}>
        <ObservationTable rows={pools} columns={[
          { key: 'name', label: 'Pool' },
          { key: 'dex', label: 'DEX' },
          { key: 'poolAddress', label: 'Pool address' },
          { key: 'liquidityUsd', label: 'Liquidity', unit: 'USD' },
          { key: 'volume24hUsd', label: '24h volume', unit: 'USD' },
          { key: 'priceChange24h', label: '24h change', unit: '%' },
        ]} />
        <p className="analytics-footnote">Liquidity is shown per pool. Missing provider values remain “Not reported”; they are not treated as zero.</p>
      </Section>

      <Section title="Trading activity" icon={<Activity size={18} />} source={tradeObservation?.provider} observedAt={tradeObservation?.observedAt}>
        <ObservationTable rows={trades.slice(0, 25)} columns={[
          { key: 'blockTime', label: 'Observed at' },
          { key: 'side', label: 'Side' },
          { key: 'trader', label: 'Transaction signer' },
          { key: 'amount', label: 'Token amount' },
          { key: 'amountUsd', label: 'USD volume', unit: 'USD' },
          { key: 'signature', label: 'Transaction signature' },
        ]} />
      </Section>

      <Section title="Holder analytics" icon={<Users size={18} />} source={holderObservation?.provider} observedAt={holderObservation?.observedAt}>
        <p className="analytics-footnote">Provider-reported addresses are not assumed to be unique beneficial owners. Account classification is unknown unless a source explicitly reports it.</p>
        <ObservationTable rows={holders.slice(0, 25)} columns={[
          { key: 'rank', label: 'Rank' },
          { key: 'wallet', label: 'Provider address' },
          { key: 'ownerAddress', label: 'Reported owner' },
          { key: 'amount', label: 'Amount' },
          { key: 'percentage', label: 'Supply share', unit: '%' },
          { key: 'accountClassification', label: 'Classification' },
        ]} />
      </Section>

      <Section title="Token security" icon={<Database size={18} />} source={controlsObservation?.provider} observedAt={controlsObservation?.observedAt}>
        {controlsObservation ? (
          <div className="analytics-metrics-grid">
            <Metric label="Mint authority" value={controls.mintAuthority} />
            <Metric label="Freeze authority" value={controls.freezeAuthority} />
            <Metric label="Token program" value={controls.token_program} />
            <Metric label="Initialized" value={controls.is_initialized} />
          </div>
        ) : <p className="analytics-empty">Token-control data was not returned by this investigation.</p>}
      </Section>

      <Section title="Creator information" icon={<Users size={18} />} source={creatorObservation?.provider} observedAt={creatorObservation?.observedAt}>
        {creatorObservation ? <Metric label="Provider-reported creator" value={creator.creatorAddress} /> : <p className="analytics-empty">Creator information was not returned. This app does not infer a creator from token accounts.</p>}
      </Section>

      <Section title="Activity timeline" icon={<Activity size={18} />}>
        {analytics.observations.length > 0 ? (
          <ol className="analytics-timeline">
            {[...analytics.observations].sort((a, b) => b.observedAt.localeCompare(a.observedAt)).map((item) => (
              <li key={item.id}><strong>{item.kind.replaceAll('_', ' ')}</strong><span><DataSourceAttribution source={item.provider} /> · {displayTime(item.observedAt)}</span></li>
            ))}
          </ol>
        ) : <p className="analytics-empty">No observations were persisted for this scan.</p>}
        <p className="analytics-footnote">This timeline shows observations from this investigation only. It does not imply continuous monitoring or historical snapshots.</p>
      </Section>

      <Section title="Provider collection" icon={<Database size={18} />}>
        <ObservationTable rows={analytics.sources} columns={[
          { key: 'provider', label: 'Provider' },
          { key: 'endpoint', label: 'Endpoint' },
          { key: 'status', label: 'Result' },
          { key: 'errorCode', label: 'Error code' },
          { key: 'durationMs', label: 'Duration (ms)' },
        ]} />
      </Section>
    </div>
  )
}

export default function AnalyticsDashboard() {
  const { scanId } = useParams()
  const query = useQuery({
    queryKey: ['analytics', scanId],
    queryFn: () => getInvestigationAnalytics(scanId!),
    enabled: Boolean(scanId),
    retry: false,
  })

  return (
    <div className="page analytics-page">
      <div className="breadcrumb">
        <NavLink to="/dashboard">Overview</NavLink><span>/</span>
        <NavLink to={`/scans/${scanId}/report`}>Investigation report</NavLink><span>/</span>
        <span>Detailed investigation</span>
      </div>
      <header className="analytics-header">
        <div><p className="eyebrow">Detailed investigation</p><h1>Token analytics</h1><code>{query.data?.mintAddress ?? scanId}</code></div>
        <NavLink className="text-link" to={`/scans/${scanId}/report`}><ArrowLeft size={16} /> Back to report</NavLink>
      </header>
      {query.isLoading && <div className="loading-card">Loading persisted investigation data…</div>}
      {query.isError && <div className="error-card" role="alert"><strong>Analytics unavailable</strong><p>{query.error.message}</p><button type="button" onClick={() => query.refetch()}>Retry</button></div>}
      {query.data && <AnalyticsContent analytics={query.data} />}
    </div>
  )
}
