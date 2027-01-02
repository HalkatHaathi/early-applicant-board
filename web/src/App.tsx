import { FileText, Briefcase, RefreshCw, UserRound } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { ago, checkFeeds, KEY, load, loadJobs, MARKS, passes, roleOf, START, store, type Data, type Filters, type Job, type Mark, type Marks } from '@/lib/board'
import { LOCAL, useHelper } from '@/lib/helper'
import { cn } from '@/lib/utils'
import { Jobs } from './Jobs'
import { ProfilePage } from './Profile'
import { Resumes } from './Resumes'
import { SetupDialog } from './Setup'

/** Marks made on the public page come along once, when it opens the page on this Mac. */
function importMarks() {
  const m = /^#marks=(.+)$/.exec(location.hash); if (!m || !LOCAL) return
  try {
    const got = JSON.parse(decodeURIComponent(m[1])) as Marks
    if (got && typeof got === 'object' && !Array.isArray(got)) store(MARKS, { ...got, ...load<Marks>(MARKS, {}) })
  } catch { /* a damaged link changes nothing */ }
  history.replaceState(null, '', location.pathname + '#jobs')
}
importMarks()
const route = () => location.hash.slice(1) || 'jobs'

export default function App() {
  const [view, setView] = useState(route), [f, setF] = useState<Filters>(() => ({ ...load(KEY, START), q: '' })), [marks, setMarks] = useState<Marks>(() => load(MARKS, {}))
  const [data, setData] = useState<Data>({ jobs: [], updated: null, checked: null }), [failed, setFailed] = useState(false), [progress, setProgress] = useState<string | null>(null), [, tick] = useState(0)
  const [setup, setSetup] = useState(false)
  const helper = useHelper(), now = useRef({ data, f, busy: false }); now.current.data = data; now.current.f = f

  useEffect(() => { const h = () => { setView(route()); scrollTo(0, 0) }; addEventListener('hashchange', h); return () => removeEventListener('hashchange', h) }, [])
  useEffect(() => { const { q, ...keep } = f; store(KEY, keep) }, [f])

  const setMark = useCallback((id: string, p: Mark) => setMarks(m => { const next = { ...m, [id]: { ...m[id], ...p } }; if (!store(MARKS, next)) toast.error('This browser would not save that change.'); return next }), [])
  const check = useCallback(async () => {
    const n = now.current; if (n.busy) return; n.busy = true; setProgress('Checking company feeds')
    try {
      const { data: d, fresh } = await checkFeeds(n.data, n.f.role === 'all', (a, b) => setProgress(`Checking company feeds, ${a} of ${b}`)); setData(d)
      if (fresh.length) { const hit = fresh.filter(j => passes(j, n.f)).length; toast(`${fresh.length} new ${fresh.length === 1 ? 'job' : 'jobs'} found${hit < fresh.length ? `, ${hit} match your filters` : ''}`) }
    } catch { toast.error('The check did not finish. Try “Check now” again.') }
    n.busy = false; setProgress(null)
  }, [])
  useEffect(() => {
    let timer = 0
    const auto = () => { tick(x => x + 1); const c = now.current.data.checked; if (!document.hidden && !(navigator as any).connection?.saveData && (!c || Date.now() - c.at > 595e3)) check() }
    loadJobs(now.current.data, now.current.f.role === 'all').then(d => { setData(d); now.current.data = d; auto(); timer = window.setInterval(auto, 6e4); document.addEventListener('visibilitychange', auto) }).catch(() => setFailed(true))
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', auto) }
  }, [check])

  const [loadingAll, setLoadingAll] = useState(false)
  useEffect(() => {
    if (f.role !== 'all' || data.every || !data.updated) return
    setLoadingAll(true); loadJobs(now.current.data, true).then(setData, () => { toast.error('The other roles did not load. Try again.'); setF(o => ({ ...o, role: 'tech' })) }).finally(() => setLoadingAll(false))
  }, [f.role, data.every, data.updated])

  const tailor = useCallback(async (j: Job) => {
    if (!helper.state) return setSetup(true)
    if (!helper.state.profile) { location.hash = 'profile'; toast('Upload your resume first, then tailor it to jobs.'); return }
    try { await helper.post('drafts', { job: j }); toast(`Tailoring your resume for ${j.company}`, { action: { label: 'View', onClick: () => { location.hash = 'resumes/' + j.id } } }) } catch (e) { toast.error((e as Error).message) }
  }, [helper.state, helper.post])

  const page = view.split('/')[0], waiting = helper.state?.drafts.filter(d => d.status === 'review' || d.status === 'need_jd').length || 0
  const { checked, updated } = data
  const status = failed ? 'Not loaded' : loadingAll ? 'Loading all roles' : progress ?? (!updated ? 'Loading jobs' : (checked ? `Feeds checked ${ago(checked.at)}${checked.failed ? `, ${checked.failed} did not answer` : ''}. ` : '') + `Full refresh ${ago(updated)}`)
  const tab = (id: string, label: string, Icon: typeof Briefcase, n = 0) => (
    <a href={'#' + id} aria-current={page === id ? 'page' : undefined} className={cn('inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none', page === id && 'bg-secondary text-foreground')}>
      <Icon className="size-4" aria-hidden /><span>{label}</span>{n > 0 && <span className="rounded-full bg-primary px-1.5 text-xs leading-5 text-primary-foreground">{n}<span className="sr-only"> to review</span></span>}
    </a>)
  return <>
    <header className="sticky top-0 z-20 border-b bg-background">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 md:px-7">
        <h1 className="text-lg font-semibold tracking-tight">Early applicant board</h1>
        <nav className="order-3 flex w-full gap-1 md:order-none md:w-auto" aria-label="Main">{tab('jobs', 'Jobs', Briefcase)}{tab('resumes', 'Resumes', FileText, waiting)}{tab('profile', 'Profile', UserRound)}</nav>
        <div className="ml-auto flex items-center gap-3">
          <p role="status" className="hidden text-right text-[13px] text-muted-foreground lg:block">{status}</p>
          <Button variant="outline" onClick={check} disabled={!!progress}><RefreshCw className={cn(progress && 'animate-spin')} />Check now</Button>
        </div>
      </div>
    </header>
    {page === 'profile' ? <ProfilePage helper={helper} marks={marks} /> : page === 'resumes' ? <Resumes helper={helper} id={view.split('/')[1]} marks={marks} onApplied={j => { const at = new Date().toISOString(); new Set([j.id, ...data.jobs.filter(x => roleOf(x) === roleOf(j) && !marks[x.id]?.status).map(x => x.id)]).forEach(id => setMark(id, { status: 'applied', at })) }} />
      : <Jobs {...{ data, failed, f, setF, marks, setMark, tailor, status }} drafts={helper.state?.drafts} />}
    <SetupDialog open={setup} onOpenChange={setSetup} marks={marks} />
    <Toaster position="bottom-center" />
  </>
}
