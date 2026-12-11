import { BrowserRouter, Link, NavLink, Navigate, Outlet, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Activity, ArrowRight, ChevronDown, Clipboard, Clock3, FileSearch, History, LayoutDashboard, LoaderCircle, Menu, Moon, RefreshCw, Search, ShieldCheck, Sun } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { askReportQuestion, createScan, getReport, getScan, listScans } from './lib/api'
import { mintAddressSchema, type Report, type ScanResponse, type ScanStatus } from './lib/types'
import './index.css'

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

function Shell({ children }: { children?: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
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
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <NavLink to="/dashboard" className="brand" aria-label="Mintovra dashboard">
          <span className="brand-mark"><ShieldCheck size={20} /></span>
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
          <button
            className="theme-toggle"
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            title={theme === 'light' ? 'Dark mode' : 'Light mode'}
          >
            {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
          </button>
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

function LandingPage() {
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
          <span className="landing-brand-mark"><ShieldCheck size={17} /></span>
          <span>mintovra</span>
        </Link>
        <nav className="landing-nav" aria-label="Landing page navigation">
          <a href="#product">Product</a>
          <a href="#how-it-works">How it works</a>
          <a href="#coverage">Coverage</a>
          <a href="#faq">FAQ</a>
        </nav>
        <Link className="landing-nav-cta" to="/dashboard">Open dashboard <ArrowRight size={15} /></Link>
      </header>

      <main className="landing-main">
        <section className="landing-hero" id="product">
          <div className="landing-hero-copy">
            <p className="landing-eyebrow"><span /> Solana token intelligence</p>
            <h1>Look closer before you <span>make a move.</span></h1>
            <p className="landing-lede">Mintovra brings token controls, holder behavior, market activity, and creator signals into one evidence-led review.</p>
            <div className="landing-actions">
              <Link className="landing-button landing-button-primary" to="/dashboard">Check a token <ArrowRight size={17} /></Link>
              <a className="landing-button landing-button-secondary" href="#how-it-works">Explore the product <ArrowRight size={16} /></a>
            </div>
            <p className="landing-note"><ShieldCheck size={15} /> Independent research starts with better information.</p>
          </div>
          <div className="orbit-visual" aria-hidden="true">
            <div className="orbit orbit-outer" />
            <div className="orbit orbit-middle" />
            <div className="orbit orbit-segments" />
            <div className="token-orbit token-orbit-wide">
              <span className="orbit-coin coin-sol">S</span>
              <span className="orbit-coin coin-gecko">
                <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2">
                  <path d="M27 23c-3.5-2.8-9-2.1-11.3 1.1-2 2.8-1.4 6.8 1.8 8.1 2.4 1 5-.5 5.1-2.9.1-2-1.6-3.6-3.6-3.5" />
                  <path d="M27 23c2.5-4 6.5-6.4 10.4-5.9l3 2.5-2 3.8-4.2 1.4-4.8-.9" />
                  <path d="m21 21-2.2-3.6-4.2-1.7m5 11.7-4.4.3-3.3 3m12 .3 1.8 4.1-.3 4.2m4.2-12.1 4.4.4 3.5 2.6" />
                  <circle cx="36.5" cy="18.8" r="1" fill="currentColor" stroke="none" />
                </svg>
              </span>
            </div>
            <div className="token-orbit token-orbit-close">
              <span className="orbit-coin coin-mint">M</span>
            </div>
            <div className="orbit-center">
              <div className="solana-mark"><span /><span /><span /></div>
              <span className="orbit-center-label">SOLANA<br />TOKEN ORBIT</span>
            </div>
          </div>
        </section>

        <section className="landing-intro landing-section" id="how-it-works">
          <div className="landing-section-title">
            <p className="landing-eyebrow">A clearer starting point</p>
            <h2>Understand the signals behind a token.</h2>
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
          <span className="landing-brand-mark"><ShieldCheck size={17} /></span>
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
      <section className="hero-panel">
        <div className="hero-copy">
          <p className="eyebrow">Solana token investigation</p>
          <h1>Investigate a token before you trust it.</h1>
          <p className="hero-description">Collect evidence across market activity, holder behavior, token controls, and creator signals.</p>
        </div>
        <form className="investigate-form" onSubmit={submit} noValidate>
          <label htmlFor="mint-address">Solana mint address</label>
          <div className={`address-input-wrap ${validation ? 'input-error' : ''}`}>
            <input id="mint-address" value={mint} onChange={(event) => { setMint(event.target.value); if (validation) setValidation('') }}
              placeholder="Paste token mint address" aria-describedby={validation ? 'mint-error' : 'mint-help'} autoComplete="off" spellCheck={false} />
            {mint && <button type="button" className="clear-button" onClick={() => setMint('')} aria-label="Clear mint address">Clear</button>}
          </div>
          {validation ? <p className="field-error" id="mint-error">{validation}</p> : <p className="field-help" id="mint-help">Accepts a Solana token mint address, not a ticker or name.</p>}
          {mutation.isError && <p className="form-error" role="alert">{mutation.error.message}</p>}
          <button className="primary-button" type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? <LoaderCircle className="spin" size={18} /> : <FileSearch size={18} />}
            {mutation.isPending ? 'Starting investigation' : 'Investigate token'}
            {!mutation.isPending && <ArrowRight size={17} />}
          </button>
        </form>
      </section>

      <section className="recent-section">
        <div className="section-heading">
          <div><p className="eyebrow">Recent activity</p><h2>Investigations</h2></div>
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
    <article className={`finding-card ${open ? 'open' : ''}`}>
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
            <dt>Observed</dt><dd>{formatDate(finding.observedAt)}</dd>
            <dt>Sources</dt><dd>{finding.sourceRefs?.join(', ') || 'No source references provided'}</dd>
          </dl>
          {finding.limitations.length > 0 && <><strong>Limitations</strong><ul>{finding.limitations.map((item) => <li key={item}>{item}</li>)}</ul></>}
          {finding.evidence.length > 0 && <><strong>Evidence</strong><ul>{finding.evidence.map((item, index) => <li key={index}>{JSON.stringify(item)}</li>)}</ul></>}
        </div>
      )}
    </article>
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
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route element={<Shell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/scans/:scanId" element={<ScanDetail />} />
          <Route path="/scans/:scanId/report" element={<ReportPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
