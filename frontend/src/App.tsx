import { BrowserRouter, Link, NavLink, Navigate, Outlet, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Activity, ArrowRight, ChevronDown, Clipboard, Clock3, FileSearch, History, LayoutDashboard, LoaderCircle, Menu, Moon, RefreshCw, Search, ShieldCheck, Sun } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { askReportQuestion, createScan, getReport, getScan, listScans, requestAiReport } from './lib/api'
import { mintAddressSchema, type Report, type ScanResponse, type ScanStatus } from './lib/types'
import AnalyticsDashboard from './pages/AnalyticsDashboard'
import { EvidenceRenderer, EvidenceValueView } from './components/EvidenceRenderer'
import { SourceReferences } from './components/DataSourceAttribution'
import './index.css'

type Theme = 'light' | 'dark'

function ThemeToggle({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const nextTheme = theme === 'light' ? 'dark' : 'light'
  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={onToggle}
      aria-label={`Switch to ${nextTheme} mode`}
      title={`Switch to ${nextTheme} mode`}
    >
      {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
    </button>
  )
}

function StatusBadge({ status }: { status: string }) {
  const labels: Record<string, string> = {
    queued: 'Queued', collecting: 'Collecting', analyzing: 'Analyzing',
    generating_report: 'Generating report', completed: 'Completed',
    partial: 'Partial', failed: 'Failed', unknown: 'Unknown',
  }
  return <span className={`status-badge status-${status}`}><span className="status-dot" />{labels[status]}</span>
}

function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button className="copy-button" type="button" onClick={copy} aria-label={`Copy mint address ${address}`}>
      <span className="address-text">{address.slice(0, 8)}…{address.slice(-6)}</span>
      {copied ? <span className="copied-label">Copied</span> : <Clipboard size={15} />}
    </button>
  )
}

function formatDate(value?: string) {
  if (!value) return 'Time unavailable'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

function Shell({ children, theme, onToggleTheme }: { children?: ReactNode; theme: Theme; onToggleTheme: () => void }) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <NavLink to="/dashboard" className="brand" aria-label="Mintovra dashboard">
          <img className="brand-logo" src="/mintovra-logo.png" alt="" />
          <span>mintovra <strong></strong></span>
        </NavLink>
        <nav className="primary-nav" aria-label="Primary navigation">
          <NavLink to="/dashboard" end onClick={() => setMenuOpen(false)}><LayoutDashboard size={18} />Overview</NavLink>
          <NavLink to="/history" onClick={() => setMenuOpen(false)}><History size={18} />Investigations</NavLink>
        </nav>
        <div className="sidebar-footer"><span className="footer-dot" />Investigation service</div>
      </aside>
      {menuOpen && <button className="menu-backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <div className="main-column">
        <header className="topbar">
          <button className="menu-button" type="button" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={21} /></button>
          <span className="topbar-title">Launch integrity</span>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </header>
        <main>{children ?? <Outlet />}</main>
      </div>
    </div>
  )
}

function LoadingState({ text = 'Loading…' }: { text?: string }) {
  return <div className="loading-card"><LoaderCircle className="spin" size={20} />{text}</div>
}

function ErrorState({ title, message, retry }: { title: string; message: string; retry?: () => void }) {
  return <div className="error-card" role="alert"><strong>{title}</strong><p>{message}</p>{retry && <button type="button" onClick={retry}><RefreshCw size={15} />Retry</button>}</div>
}

function LandingPage({ theme, onToggleTheme }: { theme: Theme; onToggleTheme: () => void }) {
  const checks = [
    { title: 'Market activity', description: 'Review available trading and liquidity signals in context.', icon: <Activity size={20} /> },
    { title: 'Holder behavior', description: 'See concentration and holder-related signals in one place.', icon: <LayoutDashboard size={20} /> },
    { title: 'Token controls', description: 'Understand the controls and permissions reported for a token.', icon: <ShieldCheck size={20} /> },
    { title: 'Creator signals', description: 'Include creator and wallet relationship signals in your review.', icon: <Search size={20} /> },
  ]
  const steps = [
    { number: '01', title: 'Paste a mint address', description: 'Start with the token’s Solana mint address. No ticker guessing.' },
    { number: '02', title: 'Gather on-chain signals', description: 'Mintovra checks configured data sources across key risk areas.' },
    { number: '03', title: 'Review the evidence', description: 'Explore findings, source coverage, and the limitations of each report.' },
  ]

  return (
    <div className="landing-page">
      <header className="landing-header">
        <Link className="landing-brand" to="/" aria-label="Mintovra home">
          <img className="landing-brand-logo" src="/mintovra-logo.png" alt="" />
          <span>mintovra</span>
        </Link>
        <nav className="landing-nav" aria-label="Landing page navigation">
          <a href="#product">Product</a>
          <a href="#how-it-works">How it works</a>
          <a href="#coverage">Coverage</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="landing-header-actions">
          <Link className="landing-nav-cta" to="/dashboard">Open dashboard <ArrowRight size={15} /></Link>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero" id="product">
          <div className="landing-hero-copy">
            <p className="landing-eyebrow"><span /> Mintovra / Solana field notes</p>
            <h1>Read the signal.<br /><span>Skip the noise.</span></h1>
            <p className="landing-lede">A closer read on token controls, holder behavior, market activity, and creator signals—with the evidence and its limits in view.</p>
            <div className="landing-actions">
              <Link className="landing-button landing-button-primary" to="/dashboard">Check a token <ArrowRight size={17} /></Link>
              <a className="landing-button landing-button-secondary" href="#how-it-works">Explore the product <ArrowRight size={16} /></a>
            </div>
            <p className="landing-note"><ShieldCheck size={15} /> Every conclusion starts with evidence, not hype.</p>
          </div>
          <div className="signal-visual" aria-hidden="true">
            <div className="signal-window">
              <div className="signal-window-header">
                <span><i /> SOLANA / EVIDENCE MAP</span>
                <span>01 — 04</span>
              </div>
              <div className="signal-map">
                <svg viewBox="0 0 520 360" role="presentation">
                  <path d="M260 180 128 83M260 180 393 81M260 180 128 277M260 180 393 279M128 83 393 81M128 277 393 279" />
                  <circle cx="260" cy="180" r="100" />
                  <circle cx="260" cy="180" r="145" />
                  <circle className="signal-point" cx="128" cy="83" r="5" />
                  <circle className="signal-point" cx="393" cy="81" r="5" />
                  <circle className="signal-point" cx="128" cy="277" r="5" />
                  <circle className="signal-point" cx="393" cy="279" r="5" />
                </svg>
                <div className="signal-core"><ShieldCheck size={26} /><span>MINT<br />IDENTITY</span></div>
                <div className="signal-label signal-label-market"><Activity size={14} /> Market</div>
                <div className="signal-label signal-label-holders"><LayoutDashboard size={14} /> Holders</div>
                <div className="signal-label signal-label-controls"><ShieldCheck size={14} /> Controls</div>
                <div className="signal-label signal-label-creator"><Search size={14} /> Creator</div>
              </div>
              <div className="signal-window-footer">
                <span>ONE MINT</span><span className="signal-footer-line" /><span>EVIDENCE STREAMS</span>
              </div>
            </div>
            <div className="signal-stamp"><span>ON-CHAIN</span><strong>RESEARCH<br />NOT HYPE</strong></div>
          </div>
        </section>

        <section className="landing-intro landing-section" id="how-it-works">
          <div className="landing-section-title">
            <p className="landing-eyebrow">A clearer starting point</p>
            <h2>Every token leaves a trail.</h2>
          </div>
          <div className="landing-section-copy">
            <p>New tokens move fast. Mintovra helps you slow down and examine the public signals that can be easy to miss when you only see a name, a chart, or a social post.</p>
            <p>Bring several areas of evidence together, then review what was found—and what the available data could not tell you.</p>
          </div>
        </section>

        <section className="landing-steps-section landing-section">
          <div className="landing-section-title">
            <p className="landing-eyebrow">How it works</p>
            <h2>From mint address to informed review.</h2>
          </div>
          <div className="landing-steps">
            {steps.map((step) => (
              <article className="landing-step" key={step.number}>
                <span className="landing-step-number">{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-coverage landing-section" id="coverage">
          <div className="landing-section-title">
            <p className="landing-eyebrow">What we look at</p>
            <h2>More context. Fewer blind spots.</h2>
            <p className="landing-section-subtitle">A structured view across the areas that matter when evaluating a Solana token.</p>
          </div>
          <div className="landing-checks">
            {checks.map((check) => (
              <article className="landing-check" key={check.title}>
                <span className="landing-check-icon">{check.icon}</span>
                <h3>{check.title}</h3>
                <p>{check.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-trust landing-section">
          <div className="landing-section-title">
            <p className="landing-eyebrow">Built for careful decisions</p>
            <h2>Evidence is a tool—not a promise.</h2>
          </div>
          <div className="landing-section-copy">
            <p>Every investigation is limited by the data available from its configured sources. Reports show coverage and may include incomplete evidence.</p>
            <p>A clean report is not proof that a token is safe. Use Mintovra as one part of your own research, not as financial advice or a guarantee.</p>
          </div>
        </section>

        <section className="landing-faq landing-section" id="faq">
          <div className="landing-section-title">
            <p className="landing-eyebrow">FAQ</p>
            <h2>Good to know before you start.</h2>
          </div>
          <div className="landing-faq-list">
            <details open>
              <summary>What is Mintovra?</summary>
              <p>Mintovra is a Solana token investigation tool that organizes available market, holder, token-control, and creator signals into a report.</p>
            </details>
            <details>
              <summary>Does a report tell me whether a token is safe?</summary>
              <p>No. A report is an evidence review, not a safety guarantee or financial advice. It can be incomplete, and missing findings do not prove a token is safe.</p>
            </details>
            <details>
              <summary>What do I need to start an investigation?</summary>
              <p>You need the token’s Solana mint address. A ticker or token name is not enough to identify the token.</p>
            </details>
            <details>
              <summary>What if some data is unavailable?</summary>
              <p>The report shows its coverage and may be marked partial when configured sources do not return data.</p>
            </details>
          </div>
        </section>

        <section className="landing-final-cta">
          <div>
            <p className="landing-eyebrow">Your next step</p>
            <h2>Start with the evidence.</h2>
            <p>Bring a Solana mint address and take a closer look.</p>
          </div>
          <Link className="landing-button landing-button-primary" to="/dashboard">Open token dashboard <ArrowRight size={17} /></Link>
        </section>
      </main>

      <footer className="landing-footer">
        <Link className="landing-brand" to="/">
          <img className="landing-brand-logo" src="/mintovra-logo.png" alt="" />
          <span>mintovra</span>
        </Link>
        <span>Research with context. Decide for yourself.</span>
        <Link to="/dashboard">Open dashboard <ArrowRight size={14} /></Link>
      </footer>
    </div>
  )
}

function Dashboard() {
  const navigate = useNavigate()
  const [mint, setMint] = useState('')
  const [validation, setValidation] = useState('')
  const history = useQuery({ queryKey: ['scans', 1], queryFn: () => listScans(1, 6), retry: false })
  const mutation = useMutation({ mutationFn: createScan, onSuccess: (scan) => navigate(`/scans/${scan.scanId}`) })
  const evidenceAreas = [
    { title: 'Market activity', description: 'Liquidity and trading context', icon: <Activity size={17} /> },
    { title: 'Holder distribution', description: 'Concentration and ownership signals', icon: <LayoutDashboard size={17} /> },
    { title: 'Token controls', description: 'Mint and freeze authority checks', icon: <ShieldCheck size={17} /> },
    { title: 'Creator signals', description: 'Available creator and wallet context', icon: <Search size={17} /> },
  ]

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = mintAddressSchema.safeParse(mint)
    if (!parsed.success) {
      setValidation(parsed.error.issues[0]?.message ?? 'Enter a valid Solana mint address')
      return
    }
    setValidation('')
    mutation.mutate(parsed.data)
  }

  return (
    <div className="page dashboard-page">
      <section className="dashboard-intro">
        <div className="dashboard-intro-copy">
          <p className="eyebrow">Mintovra / Investigation desk</p>
          <h1>Start with the mint.<br /><span>Follow the evidence.</span></h1>
          <p>Review a Solana token through its available market, holder, control, and creator signals.</p>
        </div>
        <div className="network-badge">
          <span className="network-mark"><span /><span /><span /></span>
          <span><small>NETWORK</small><strong>Solana</strong></span>
          <span className="network-cluster">MAINNET</span>
        </div>
      </section>

      <div className="dashboard-workspace">
        <section className="hero-panel">
          <div className="dashboard-panel-heading">
            <span className="dashboard-step">01</span>
            <div><p className="eyebrow">New investigation</p><h2>Enter a mint address</h2></div>
          </div>
          <p className="dashboard-panel-copy">Use the token’s Solana mint address. We’ll gather the available evidence and show where coverage is limited.</p>
          <form className="investigate-form" onSubmit={submit} noValidate>
            <label htmlFor="mint-address">Solana mint address</label>
            <div className={`address-input-wrap ${validation ? 'input-error' : ''}`}>
              <input id="mint-address" value={mint} onChange={(event) => { setMint(event.target.value); if (validation) setValidation('') }}
                placeholder="Paste token mint address" aria-describedby={validation ? 'mint-error' : 'mint-help'} autoComplete="off" spellCheck={false} />
              {mint && <button type="button" className="clear-button" onClick={() => setMint('')} aria-label="Clear mint address">Clear</button>}
            </div>
            {validation ? <p className="field-error" id="mint-error">{validation}</p> : <p className="field-help" id="mint-help">A ticker, wallet address, or EVM contract address won’t work here.</p>}
            {mutation.isError && <p className="form-error" role="alert">{mutation.error.message}</p>}
            <button className="primary-button" type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <LoaderCircle className="spin" size={18} /> : <FileSearch size={18} />}
              {mutation.isPending ? 'Starting investigation' : 'Investigate token'}
              {!mutation.isPending && <ArrowRight size={17} />}
            </button>
          </form>
        </section>

        <aside className="scope-panel">
          <div className="scope-panel-heading">
            <div><p className="eyebrow">Evidence scope</p><h2>Four signal groups</h2></div>
            <span className="scope-count">04</span>
          </div>
          <div className="evidence-area-list">
            {evidenceAreas.map((area) => (
              <div className="evidence-area" key={area.title}>
                <span className="evidence-area-icon">{area.icon}</span>
                <span><strong>{area.title}</strong><small>{area.description}</small></span>
              </div>
            ))}
          </div>
          <p className="scope-note">Coverage depends on data returned by configured sources. An incomplete report is not a safety signal.</p>
        </aside>
      </div>

      <section className="recent-section dashboard-recent">
        <div className="section-heading">
          <div><p className="eyebrow">Your research history</p><h2>Recent investigations</h2></div>
          <NavLink className="text-link" to="/history">View all <ArrowRight size={15} /></NavLink>
        </div>
        {history.isLoading && <LoadingState text="Loading investigations…" />}
        {history.isError && <ErrorState title="Investigations unavailable" message={history.error.message} retry={() => history.refetch()} />}
        {history.isSuccess && history.data.scans.length === 0 && (
          <div className="empty-state"><span className="empty-icon"><Activity size={22} /></span><h3>No investigations yet</h3><p>Submit a Solana mint address to begin the first evidence review.</p></div>
        )}
        {history.isSuccess && history.data.scans.length > 0 && (
          <div className="scan-list">
            {history.data.scans.map((scan) => (
              <NavLink to={scan.status === 'completed' || scan.status === 'partial' ? `/scans/${scan.scanId}/report` : `/scans/${scan.scanId}`} className="scan-row" key={scan.scanId}>
                <div className="scan-identity"><span className="token-glyph"><ShieldCheck size={18} /></span><div><strong><CopyAddress address={scan.mintAddress} /></strong><span>{formatDate(scan.createdAt)}</span></div></div>
                <StatusBadge status={scan.status} /><ArrowRight className="row-arrow" size={17} />
              </NavLink>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function Lifecycle({ scan }: { scan: ScanResponse }) {
  const stages: Array<{ label: string; match: ScanStatus[] }> = [
    { label: 'Queued', match: ['queued'] },
    { label: 'Collecting data', match: ['collecting'] },
    { label: 'Analyzing evidence', match: ['analyzing'] },
    { label: 'Generating report', match: ['generating_report'] },
  ]
  const terminal = ['completed', 'partial', 'failed'].includes(scan.status)
  const statusIndex = stages.findIndex((stage) => stage.match.includes(scan.status))
  return (
    <ol className="lifecycle" aria-label="Investigation lifecycle">
      {stages.map((stage, index) => {
        const complete = terminal || index < statusIndex
        const active = !terminal && index === statusIndex
        return (
          <li key={stage.label} className={complete ? 'stage-complete' : active ? 'stage-active' : ''}>
            <span className="stage-marker">{complete ? '✓' : index + 1}</span>
            <span>{stage.label}</span>
          </li>
        )
      })}
    </ol>
  )
}

function ScanDetail() {
  const { scanId } = useParams()
  const navigate = useNavigate()
  const query = useQuery({
    queryKey: ['scan', scanId],
    queryFn: () => getScan(scanId!),
    enabled: Boolean(scanId),
    refetchInterval: (result) => {
      const status = result.state.data?.status
      return status && ['completed', 'partial', 'failed'].includes(status) ? false : 3000
    },
  })
  if (query.isLoading) return <div className="page"><LoadingState text="Loading investigation…" /></div>
  if (query.isError) return <div className="page"><ErrorState title="Unable to load investigation" message={query.error.message} retry={() => query.refetch()} /></div>
  if (!query.data) return null
  const scan = query.data
  const terminal = ['completed', 'partial', 'failed'].includes(scan.status)
  return (
    <div className="page detail-page">
      <div className="breadcrumb"><NavLink to="/dashboard">Overview</NavLink><span>/</span><span>Investigation</span></div>
      <section className="detail-header">
        <div><p className="eyebrow">Investigation</p><h1>{terminal ? 'Investigation complete' : 'Investigation in progress'}</h1></div>
        <StatusBadge status={scan.status} />
      </section>
      <section className="detail-grid">
        <div className="card progress-card">
          <div className="card-heading"><h2>Scan lifecycle</h2><span><Clock3 size={15} />Started {formatDate(scan.createdAt)}</span></div>
          <Lifecycle scan={scan} />
          {scan.progress && <div className="progress-context"><span>{scan.progress.currentProvider ? `Current provider: ${scan.progress.currentProvider}` : `Current stage: ${scan.progress.stage}`}</span><span>{scan.progress.providersCompleted} of {scan.progress.providersTotal} providers</span></div>}
          {scan.status === 'failed' && scan.error && <div className="failed-notice"><strong>Investigation failed</strong><p>{scan.error.message}</p></div>}
          {terminal && scan.status !== 'failed' && <button className="primary-button" type="button" onClick={() => navigate(`/scans/${scan.scanId}/report`)}>View report <ArrowRight size={17} /></button>}
        </div>
        <aside className="card identity-card">
          <p className="eyebrow">Token identity</p>
          <strong className="identity-address">{scan.mintAddress}</strong>
          <CopyAddress address={scan.mintAddress} />
          <dl>
            <div><dt>Scan ID</dt><dd>{scan.scanId}</dd></div>
            <div><dt>Depth</dt><dd>{scan.depth ?? 'Not provided'}</dd></div>
            <div><dt>Updated</dt><dd>{formatDate(scan.updatedAt)}</dd></div>
          </dl>
        </aside>
      </section>
    </div>
  )
}

function HistoryPage() {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const query = useQuery({ queryKey: ['history', page], queryFn: () => listScans(page, 20) })
  const filtered = query.data?.scans.filter((scan) => scan.mintAddress.toLowerCase().includes(search.toLowerCase())) ?? []
  return (
    <div className="page history-page">
      <div className="breadcrumb"><NavLink to="/dashboard">Overview</NavLink><span>/</span><span>Investigations</span></div>
      <section className="detail-header"><div><p className="eyebrow">Scan archive</p><h1>Investigations</h1></div></section>
      <div className="history-toolbar">
        <div className="search-box"><Search size={16} /><input aria-label="Search investigations by mint address" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search mint address" /></div>
      </div>
      {query.isLoading && <LoadingState text="Loading investigations…" />}
      {query.isError && <ErrorState title="Unable to load investigations" message={query.error.message} retry={() => query.refetch()} />}
      {query.isSuccess && query.data.scans.length === 0 && <div className="empty-state"><span className="empty-icon"><Activity size={22} /></span><h3>No investigations yet</h3><p>Submit a mint address from the overview to begin.</p></div>}
      {query.isSuccess && query.data.scans.length > 0 && (
        <>
          <div className="history-list">
            {filtered.map((scan) => (
              <NavLink className="history-row" key={scan.scanId} to={scan.status === 'completed' || scan.status === 'partial' ? `/scans/${scan.scanId}/report` : `/scans/${scan.scanId}`}>
                <div className="scan-identity"><span className="token-glyph"><ShieldCheck size={18} /></span><div><strong><CopyAddress address={scan.mintAddress} /></strong></div></div>
                <StatusBadge status={scan.status} />
                <time dateTime={scan.createdAt}>{formatDate(scan.createdAt)}</time>
                <ArrowRight className="row-arrow" size={17} />
              </NavLink>
            ))}
          </div>
          {filtered.length === 0 && search && <div className="empty-state"><h3>No matching investigations</h3><p>Try another mint address.</p></div>}
          {query.data.pagination.totalPages > 1 && (
            <div className="history-pagination">
              <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
              <span>Page {page} of {query.data.pagination.totalPages}</span>
              <button type="button" disabled={page >= query.data.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function FindingCard({ finding }: { finding: Report['findings'][number] }) {
  const [open, setOpen] = useState(false)
  return (
    <article className={`finding-card ${open ? 'open' : ''}`} id={`finding-${finding.code}`}>
      <button className="finding-summary" type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <StatusBadge status={finding.severity} />
        <div><strong>{finding.title}</strong><p>{finding.description}</p></div>
        <ChevronDown size={18} />
      </button>
      {open && (
        <div className="finding-detail">
          <dl>
            <dt>Category</dt><dd>{finding.category}</dd>
            <dt>Rule</dt><dd>{finding.code}</dd>
            <dt>Confidence</dt><dd>{Math.round(finding.confidence * 100)}%</dd>
            <dt>Verification</dt><dd>{finding.verificationStatus?.replaceAll('_', ' ') ?? 'Provider reported'}</dd>
            <dt>Measured value</dt><dd><EvidenceValueView value={finding.measuredValue} unit={finding.unit} /></dd>
            <dt>Observed</dt><dd>{formatDate(finding.observedAt)}</dd>
            <dt>Sources</dt><dd>{finding.sourceRefs?.length ? <SourceReferences references={finding.sourceRefs} /> : 'No source references provided'}</dd>
          </dl>
          {finding.limitations.length > 0 && <><strong>Limitations</strong><ul>{finding.limitations.map((item) => <li key={item}>{item}</li>)}</ul></>}
          <strong>Evidence</strong>
          <EvidenceRenderer evidence={finding.evidence} />
        </div>
      )}
    </article>
  )
}

function AiReportPanel({ scanId }: { scanId: string }) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['ai-report', scanId],
    queryFn: () => requestAiReport(scanId),
    retry: false,
    staleTime: 5 * 60_000,
  })
  const regenerate = useMutation({
    mutationFn: () => requestAiReport(scanId, true),
    onSuccess: (report) => queryClient.setQueryData(['ai-report', scanId], report),
  })

  const state = query.data
  const content = state?.status === 'ready' ? state.content : undefined
  return (
    <section className="ai-report-card" aria-label="AI investigation report">
      <div>
        <p className="ai-report-label">AI interpretation · Evidence-linked</p>
        <h2>Investigation assessment</h2>
        <p className="analytics-footnote">The deterministic findings and risk indicator remain the source of measured results. AI explains the available evidence; it does not change the risk indicator.</p>
      </div>
      {query.isLoading && <LoadingState text="Preparing an evidence-grounded assessment…" />}
      {query.isError && (
        <div className="error-card" role="alert">
          <strong>AI interpretation is temporarily unavailable</strong>
          <p>{query.error.message} The deterministic report and detailed evidence are still available below.</p>
          <button type="button" onClick={() => regenerate.mutate()} disabled={regenerate.isPending}>
            {regenerate.isPending ? 'Retrying…' : 'Retry AI report'}
          </button>
        </div>
      )}
      {state?.status === 'failed' && (
        <div className="error-card" role="status">
          <strong>{state.errorCode === 'AI_NOT_CONFIGURED' ? 'AI reports are not configured' : 'AI interpretation could not be generated'}</strong>
          <p>The deterministic evidence report is unaffected. Check the report below or retry the interpretation.</p>
          {state.errorCode !== 'AI_NOT_CONFIGURED' && <button type="button" onClick={() => regenerate.mutate()} disabled={regenerate.isPending}>{regenerate.isPending ? 'Retrying…' : 'Retry AI report'}</button>}
        </div>
      )}
      {state?.status === 'generating' && <LoadingState text="The AI report is still being generated…" />}
      {regenerate.isError && <p className="field-error" role="alert">{regenerate.error.message}</p>}
      {content && (
        <>
          <div className="ai-report-claim"><h3>Overall assessment</h3><p>{content.overallAssessment}</p></div>
          <div className="ai-report-claim"><h3>Executive summary</h3><p>{content.executiveSummary}</p></div>
          <div className="ai-report-grid">
            {content.findingExplanations.length > 0 && (
              <div><h3>Significant indicators</h3><ul className="ai-report-list">
                {content.findingExplanations.map((item) => (
                  <li key={item.findingCode}>
                    <a href={`#finding-${encodeURIComponent(item.findingCode)}`}>{item.findingCode}</a>: {item.explanation}
                    {item.evidenceRefs.length > 0 && <small>Evidence refs: {item.evidenceRefs.join(', ')}</small>}
                  </li>
                ))}
              </ul></div>
            )}
            {content.positiveIndicators.length > 0 && (
              <div><h3>Verified positive indicators</h3><ul className="ai-report-list">
                {content.positiveIndicators.map((item) => <li key={item.evidenceRef}>{item.explanation}<small>Evidence: {item.evidenceRef}</small></li>)}
              </ul></div>
            )}
            {content.missingInformation.length > 0 && (
              <div><h3>Missing information</h3><ul className="ai-report-list">
                {content.missingInformation.map((item) => <li key={item.category}><strong>{item.category.replaceAll('_', ' ')}</strong>: {item.explanation}</li>)}
              </ul></div>
            )}
            {content.recommendedInvestigations.length > 0 && (
              <div><h3>Recommended next investigations</h3><ul className="ai-report-list">
                {content.recommendedInvestigations.map((item, index) => <li key={index}>{item}</li>)}
              </ul></div>
            )}
          </div>
          <p className="analytics-footnote">Generated with {state?.model ?? 'Gemini'} · {formatDate(state?.generatedAt)} · Version {state?.version ?? 1}</p>
        </>
      )}
    </section>
  )
}

function ReportPage() {
  const { scanId } = useParams()
  const [question, setQuestion] = useState('')
  const query = useQuery({ queryKey: ['report', scanId], queryFn: () => getReport(scanId!), enabled: Boolean(scanId), refetchInterval: (result) => 'pending' in (result.state.data ?? {}) ? 3000 : false })
  const explanation = useMutation({
    mutationFn: (value: string) => askReportQuestion(scanId!, value),
  })
  if (query.isLoading) return <div className="page"><LoadingState text="Loading report…" /></div>
  if (query.isError) return <div className="page"><ErrorState title="Report unavailable" message={query.error.message} retry={() => query.refetch()} /></div>
  if (!query.data) return null
  if ('pending' in query.data) return (
    <div className="page"><div className="breadcrumb"><NavLink to="/dashboard">Overview</NavLink><span>/</span><span>Report</span></div><LoadingState text={query.data.message} /></div>
  )
  const report = query.data
  const unavailable = Object.entries(report.coverage).filter(([, covered]) => !covered).map(([key]) => key)
  return (
    <div className="page report-page">
      <div className="breadcrumb"><NavLink to="/dashboard">Overview</NavLink><span>/</span><NavLink to={`/scans/${report.scanId}`}>Investigation</NavLink><span>/</span><span>Report</span></div>
      <section className="report-header">
        <div><p className="eyebrow">Investigation report</p><h1>Token evidence review</h1><CopyAddress address={report.mintAddress} /></div>
        <StatusBadge status={report.status} />
      </section>
      <section className="report-grid" aria-label="Report summary">
        <div className="metric-card"><span>Risk indicator</span><strong><StatusBadge status={report.summary.riskIndicator} /></strong></div>
        <div className="metric-card"><span>Data completeness</span><strong>{Math.round(report.summary.dataCompleteness * 100)}%</strong></div>
        <div className="metric-card"><span>Findings</span><strong>{report.findings.length}</strong></div>
      </section>
      {report.status === 'partial' && <div className="coverage-notice"><ShieldCheck size={22} /><div><strong>Partial evidence coverage</strong><p>Unavailable areas: {unavailable.length ? unavailable.join(', ') : 'some configured sources'}. This report is incomplete and must not be treated as proof of safety.</p></div></div>}
      {unavailable.length === 0 && report.status === 'completed' && <div className="coverage-notice"><ShieldCheck size={22} /><div><strong>Coverage available</strong><p>Configured coverage areas returned data. Missing findings do not prove the token is safe.</p></div></div>}
      <AiReportPanel scanId={report.scanId} />
      <div className="ai-report-actions">
        <NavLink className="primary-button" to={`/scans/${report.scanId}/analytics`}>Explore detailed investigation <ArrowRight size={17} /></NavLink>
      </div>
      <section className="ai-question-section">
        <div className="section-heading">
          <div><p className="eyebrow">Evidence assistant</p><h2>Ask about this report</h2></div>
        </div>
        <form
          className="ai-question-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (question.trim().length >= 3) explanation.mutate(question.trim())
          }}
        >
          <label htmlFor="report-question">Question</label>
          <textarea
            id="report-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            minLength={3}
            maxLength={1000}
            placeholder="What evidence supports the coverage result?"
          />
          <button className="primary-button" type="submit" disabled={question.trim().length < 3 || explanation.isPending}>
            {explanation.isPending ? <LoaderCircle className="spin" size={18} /> : <FileSearch size={18} />}
            {explanation.isPending ? 'Checking report' : 'Ask'}
          </button>
        </form>
        {explanation.isError && <ErrorState title="Unable to answer" message={explanation.error.message} retry={() => explanation.mutate(question.trim())} />}
        {explanation.isSuccess && (
          <article className="ai-answer">
            <strong>Answer</strong>
            <p>{explanation.data.answer}</p>
            {explanation.data.citations.length > 0 && (
              <>
                <strong>Cited findings</strong>
                <ul>{explanation.data.citations.map((citation) => <li key={citation.code}><span>{citation.code}</span> — {citation.title}</li>)}</ul>
              </>
            )}
          </article>
        )}
      </section>
      <section className="findings-section">
        <h2>Findings</h2>
        {report.findings.length === 0 ? <div className="empty-state"><h3>No findings returned</h3><p>The configured checks returned no findings. This does not establish that the token is safe.</p></div> : <div className="finding-list">{report.findings.map((finding, index) => <FindingCard key={`${finding.code}-${index}`} finding={finding} />)}</div>}
      </section>
    </div>
  )
}

function App() {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('pumpfun-theme')
    if (saved === 'light' || saved === 'dark') return saved
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('pumpfun-theme', theme)
  }, [theme])

  function toggleTheme() {
    setTheme((current) => current === 'light' ? 'dark' : 'light')
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage theme={theme} onToggleTheme={toggleTheme} />} />
        <Route element={<Shell theme={theme} onToggleTheme={toggleTheme} />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/scans/:scanId" element={<ScanDetail />} />
          <Route path="/scans/:scanId/report" element={<ReportPage />} />
          <Route path="/scans/:scanId/analytics" element={<AnalyticsDashboard />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
