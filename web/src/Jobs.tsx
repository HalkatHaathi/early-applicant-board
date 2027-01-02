import { Check, ExternalLink, ListFilter, Search, Sparkles, X } from 'lucide-react'
import { useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ago, BOARDS, countOf, hours, parseCount, passes, roleOf, safe, short, shownCount, START, type Data, type Filters, type Job, type Mark, type Marks, type Sources } from '@/lib/board'
import type { Draft } from '@/lib/helper'
import { cn } from '@/lib/utils'

type SetF = Dispatch<SetStateAction<Filters>>
const DRAFT: Record<Draft['status'], string> = { queued: 'Waiting to tailor', working: 'Tailoring', need_jd: 'Needs description', review: 'Review resume', ready: 'Resume ready', applied: 'View resume', failed: 'See problem' }

const num = (n?: number) => (n ?? 0).toLocaleString('en-IN')

function FilterPanel({ f, setF, counts, totals, meta, prefix }: { meta?: Sources; f: Filters; setF: SetF; counts: Record<string, number>; totals: Record<string, number>; prefix: string }) {
  const radio = (name: 'where' | 'level' | 'role' | 'kind', title: string, list: [string, string, string?][]) => <fieldset>
    <legend className="mb-2 text-sm font-semibold">{title}</legend>
    <RadioGroup value={f[name]} onValueChange={v => setF(o => ({ ...o, [name]: v }))} className="gap-0.5">{list.map(([v, t, hint]) => <Label key={v} htmlFor={prefix + name + v} className="items-start gap-2.5 py-1.5 font-normal">
      <RadioGroupItem id={prefix + name + v} value={v} className="mt-px bg-background" /><span className="leading-snug">{t}{hint && <span className="block text-[13px] text-muted-foreground">{hint}</span>}</span></Label>)}</RadioGroup></fieldset>
  return <div className="grid gap-6">
    <fieldset><legend className="mb-2 text-sm font-semibold">Job board</legend>
      {BOARDS.map(b => <Label key={b} htmlFor={prefix + b} className="gap-2.5 py-1.5 font-normal"><Checkbox id={prefix + b} className="bg-background" checked={!f.off.includes(b)} onCheckedChange={on => setF(o => ({ ...o, off: on ? o.off.filter(x => x !== b) : [...o.off, b] }))} /><span className="flex-1">{b}</span><span className="text-[13px] text-muted-foreground" title="Jobs that match your other filters, out of all jobs from this board">{counts[b] || 0} of {totals[b] || 0}</span></Label>)}
      <Separator className="my-2" />
      <Label htmlFor={prefix + 'yc'} className="gap-2.5 py-1.5 font-normal"><Checkbox id={prefix + 'yc'} className="bg-background" checked={f.yc} onCheckedChange={on => setF(o => ({ ...o, yc: !!on }))} />YC startups only</Label></fieldset>
    {radio('role', 'Role', [['tech', 'AI and software'], ['all', 'All roles', 'Sales, design, operations and the rest']])}
    {radio('where', 'Where', [['me', 'Open to you', 'India, remote, or abroad with a visa route'], ['open', 'India or remote'], ['India', 'India'], ['all', 'Anywhere']])}
    {radio('level', 'Level', [['ok', 'Not senior', 'Hides roles asking for 4 or more years'], ['Junior', 'Intern or junior'], ['all', 'All levels']])}
    <fieldset><legend className="mb-2 text-sm font-semibold">Posted within</legend>
      <ToggleGroup type="single" variant="outline" value={f.age} onValueChange={v => v && setF(o => ({ ...o, age: v }))} className="w-full bg-background" aria-label="Posted within">{[['1', '24h'], ['3', '3d'], ['7', '7d'], ['30', '30d']].map(([v, t]) => <ToggleGroupItem key={v} value={v} className="flex-1 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">{t}</ToggleGroupItem>)}</ToggleGroup></fieldset>
    {radio('kind', 'LinkedIn companies', [['ok', 'Startups and product companies'], ['all', 'All companies', 'Adds IT services, staffing, banks and large firms']])}
    {meta?.perSource && <section className="grid gap-1 text-[13px] text-muted-foreground"><h3 className="text-sm font-semibold text-foreground">What’s covered</h3>
      <p>Jobs posted in the last 30 days.</p>
      <p>{num(meta.companiesHiring)} YC companies, all roles{meta.ycOldest && `, each page read in the last ${short(hours({ posted: meta.ycOldest } as Job))}`}.</p>
      <p>{num(meta.feeds)} startup boards, all roles, read at every refresh.</p>
      <p>{num(meta.boardsRead)} of {num(meta.boards)} more Ashby, Greenhouse and Lever boards, AI and software roles in India or remote{meta.boardsOldest && `, each read in the last ${short(hours({ posted: meta.boardsOldest } as Job))}`}.</p>
      <p>{num(meta.perSource.LinkedIn)} LinkedIn AI jobs in India, updated once a day.</p></section>}
    <Button variant="ghost" size="sm" className="justify-self-start text-primary" onClick={() => setF(o => ({ ...START, show: o.show, sort: o.sort }))}>Reset filters</Button>
  </div>
}

function Row({ j, others, m, draft, setMark, move, tailor }: { j: Job; others: Job[]; m?: Mark; draft?: Draft; setMark: (id: string, p: Mark) => void; move: (j: Job, s: Mark['status']) => void; tailor: (j: Job) => void }) {
  const h = hours(j), n = countOf(j, m), shown = shownCount(j, m), good = 'bg-good text-good-foreground'
  const tag = (t: string, c = '') => <Badge variant="secondary" className={cn('rounded-md font-normal', c)}>{t}</Badge>
  const note = (el: HTMLInputElement) => {
    if (el.value === shown) return
    const p = parseCount(el.value)
    if (!p && el.value.trim()) { toast.error('Type a number, such as 40 or 100+.'); el.value = shown; return }
    setMark(j.id, p ? { ...p, countAt: new Date().toISOString(), was: m?.count != null ? { label: m.label ?? String(m.count) } : null } : { count: null, label: null, countAt: null, was: null })
  }
  return <article className="-mx-3 grid grid-cols-[44px_minmax(0,1fr)] gap-x-4 gap-y-3 border-b px-3 py-4 transition-colors [content-visibility:auto] [contain-intrinsic-size:auto_130px] last:border-b-0 hover:bg-accent/60 lg:grid-cols-[52px_minmax(0,1fr)_auto]">
    <div className={cn('text-lg leading-snug font-semibold text-muted-foreground', h < 24 && 'text-hot-foreground')} title={'Posted ' + new Date(j.posted).toLocaleString()}>{short(h)}</div>
    <div className="min-w-0">
      <h3 className="leading-snug font-semibold text-pretty"><a href={safe(j.url)} target="_blank" rel="noopener" className="underline-offset-4 hover:underline">{j.title}</a></h3>
      <p className="text-[15px] break-words"><strong className="font-semibold">{j.company}</strong>{j.batch && `, YC ${j.batch}`}{j.size ? `, ${j.size} people` : ''}{j.loc && ` in ${j.loc}`}</p>
      {j.about && <p className="max-w-[78ch] text-[15px] text-muted-foreground">{j.about}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {j.live && tag('Just found', 'bg-hot text-hot-foreground')}{n != null && n <= 25 && tag('Few applicants', good)}{j.years === 0 && tag('New grads OK', good)}{!!j.years && tag(`${j.years}+ years`)}
        {j.visa === 'open' && tag('No US visa needed', good)}{j.visa === 'yes' && tag('Sponsors visas', good)}{j.visa === 'no' && j.where !== 'India' && tag('US work rights needed')}{j.where === 'Remote, region limits' && tag('Remote in some regions')}{j.pay && tag(j.pay)}{tag(j.source)}{tag(`Fit ${j.fit}/100`)}
      </div>
      {others.length > 0 && <details className="mt-1.5 text-sm"><summary className="w-fit cursor-pointer text-muted-foreground hover:text-foreground">Posted {others.length + 1} times</summary><ul className="mt-1 grid gap-1">{others.map(o => <li key={o.id}><a href={safe(o.url)} target="_blank" rel="noopener" className="text-primary underline underline-offset-4">{o.loc || o.source}</a><span className="text-muted-foreground">, {short(hours(o))} ago{o.applicants != null && `, ${shownCount(o).toLowerCase()} applicants`}</span></li>)}</ul></details>}
      {j.reposted && <p className="mt-1.5 text-sm text-destructive">Older than it looks: first listed on YC around {new Date(j.reposted).toLocaleDateString([], { month: 'short', year: 'numeric' })}</p>}
    </div>
    <div className="col-start-2 flex flex-col items-start gap-2 lg:col-start-3 lg:items-end">
      <div className="flex flex-wrap gap-1.5 sm:gap-2">
        {draft ? <Button size="sm" variant={draft.status === 'review' || draft.status === 'need_jd' ? 'default' : 'outline'} asChild><a href={'#resumes/' + draft.id} aria-label={`${DRAFT[draft.status]} for ${j.title} at ${j.company}`}>{DRAFT[draft.status]}</a></Button>
          : <Button size="sm" variant="outline" onClick={() => tailor(j)} aria-label={`Tailor resume for ${j.title} at ${j.company}`}><Sparkles className="hidden sm:block" />Tailor resume</Button>}
        <Button size="sm" variant={m?.status === 'applied' ? 'secondary' : 'outline'} onClick={() => move(j, m?.status === 'applied' ? null : 'applied')} aria-label={`${m?.status === 'applied' ? 'Move back to To apply' : 'Mark applied'}: ${j.title} at ${j.company}`}><Check />{m?.status === 'applied' ? 'Applied' : 'Mark applied'}</Button>
        <Button size="icon-sm" variant={m?.status === 'skip' ? 'secondary' : 'ghost'} onClick={() => move(j, m?.status === 'skip' ? null : 'skip')} title={m?.status === 'skip' ? 'Move back' : 'Skip'} aria-label={`${m?.status === 'skip' ? 'Move back to To apply' : 'Skip'}: ${j.title} at ${j.company}`}>{m?.status === 'skip' ? <Check /> : <X />}</Button>
      </div>
      <Label className="gap-2 font-normal text-muted-foreground">Applicants<Input key={shown} defaultValue={shown} placeholder="Unknown" title="Type a number or paste LinkedIn’s wording" autoComplete="off" onBlur={e => note(e.target)} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} className="h-8 w-24 bg-background text-right text-foreground" /></Label>
      <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted-foreground">
        {m?.countAt ? <span>You noted {ago(m.countAt)}{m.was && `, was ${m.was.label}`}</span> : j.countAt && <span>Counted {ago(j.countAt)}{j.was != null && `, was ${j.was}`}</span>}
        <a href={j.linkedin ? safe(j.linkedin) : 'https://www.linkedin.com/jobs/search/?sortBy=DD&keywords=' + encodeURIComponent(j.company + ' ' + j.title)} target="_blank" rel="noopener" className="inline-flex items-center gap-1 py-1.5 text-primary underline underline-offset-4 lg:py-0">{j.linkedin ? 'Open on LinkedIn' : 'Find on LinkedIn'}<ExternalLink className="size-3" aria-hidden /></a></p>
    </div>
  </article>
}

export function Jobs({ data, failed, f, setF, marks, setMark, tailor, drafts, status }: { data: Data; failed: boolean; f: Filters; setF: SetF; marks: Marks; setMark: (id: string, p: Mark) => void; tailor: (j: Job) => void; drafts?: Draft[]; status: string }) {
  const [limit, setLimit] = useState(50), change: SetF = v => { setLimit(50); setF(v) }
  const byId = useMemo(() => new Map(drafts?.map(d => [d.id, d])), [drafts])
  const inTab = (j: Job, t: string) => t === 'todo' ? !marks[j.id]?.status : marks[j.id]?.status === t
  const totals = useMemo(() => { const n: Record<string, number> = {}, seen = new Set<string>(); for (const j of data.jobs) { const k = j.source + roleOf(j); if (!seen.has(k)) { seen.add(k); n[j.source] = (n[j.source] || 0) + 1 } } return n }, [data.jobs])
  const { rows, groupOf, tabs, counts } = useMemo(() => {
    const hit = data.jobs.filter(j => passes(j, f)), all = hit.filter(j => inTab(j, f.show)).sort((a, b) => +new Date(b.posted) - +new Date(a.posted)), counts: Record<string, number> = {}
    if (f.sort === 'fit') all.sort((a, b) => b.fit - a.fit)
    if (f.sort === 'few') all.sort((a, b) => (countOf(a, marks[a.id]) ?? 1e9) - (countOf(b, marks[b.id]) ?? 1e9))
    const seen = new Set<string>()
    for (const j of data.jobs) if (passes(j, f, true) && inTab(j, f.show) && !seen.has(j.source + roleOf(j))) { seen.add(j.source + roleOf(j)); counts[j.source] = (counts[j.source] || 0) + 1 }
    const groupOf = new Map<string, Job[]>()
    for (const j of all) { const k = roleOf(j), g = groupOf.get(k); if (g) g.push(j); else groupOf.set(k, [j]) }
    return { rows: [...groupOf.values()].map(g => g[0]), groupOf, counts, tabs: Object.fromEntries(['todo', 'applied', 'skip'].map(t => [t, new Set(hit.filter(j => inTab(j, t)).map(roleOf)).size])) }
  }, [data.jobs, f, marks])
  const move = (j: Job, s: Mark['status']) => {
    const group = (groupOf.get(roleOf(j)) || [j]).map(x => [x.id, marks[x.id]?.status ?? null] as const), at = new Date().toISOString()
    group.forEach(([id]) => setMark(id, { status: s, at }))
    toast(`${j.title} ${s === 'applied' ? 'marked as applied' : s === 'skip' ? 'skipped' : 'moved back to To apply'}`, { action: { label: 'Undo', onClick: () => group.forEach(([id, before]) => setMark(id, { status: before })) } })
  }
  const active = f.off.length + (f.yc ? 1 : 0) + (['role', 'kind', 'where', 'level', 'age'] as const).filter(k => f[k] !== START[k]).length
  const shown = rows.slice(0, limit), groups: [string, number, number][] = f.sort === 'new' ? [['Last 24 hours', 0, 24], ['This week', 24, 168], ['Earlier', 168, 1e9]] : [['', 0, 1e9]]
  const row = (j: Job) => <Row key={j.id} j={j} others={groupOf.get(roleOf(j))!.slice(1)} m={marks[j.id]} draft={groupOf.get(roleOf(j))!.map(x => byId.get(x.id)).find(Boolean)} {...{ setMark, move, tailor }} />
  const empty = { todo: ['No jobs match these filters', 'Try a longer period, another place or more job boards.'], applied: ['Nothing marked as applied here', 'Press “Mark applied” on a job and it moves to this tab.'], skip: ['Nothing skipped here', 'Jobs you skip move to this tab, so you can bring them back.'] }[f.show]!
  return <div className="mx-auto grid max-w-[1360px] lg:grid-cols-[272px_minmax(0,1fr)]">
    <aside className="sticky top-[57px] hidden h-[calc(100dvh-57px)] overflow-y-auto bg-muted px-7 py-6 [scrollbar-width:thin] lg:block"><FilterPanel f={f} setF={change} counts={counts} totals={totals} meta={data.meta} prefix="d-" /></aside>
    <main className="min-w-0 px-4 pt-5 pb-20 md:px-7">
      <p className="mb-3 text-[13px] text-muted-foreground lg:hidden">{status}</p>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full flex-1 basis-full md:basis-0"><Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" aria-hidden /><Input type="search" aria-label="Search jobs" placeholder="Search company, title or place" value={f.q} onChange={e => change(o => ({ ...o, q: e.target.value }))} className="h-10 pl-9" /></div>
        <Sheet><SheetTrigger asChild><Button variant="outline" size="lg" className="lg:hidden"><ListFilter />Filters{active > 0 && <span className="rounded-full bg-primary px-1.5 text-xs leading-5 text-primary-foreground">{active}</span>}</Button></SheetTrigger>
          <SheetContent side="left" className="overflow-y-auto"><SheetHeader><SheetTitle>Filters</SheetTitle><SheetDescription className="sr-only">Choose which jobs to show</SheetDescription></SheetHeader><div className="px-4 pb-8"><FilterPanel f={f} setF={change} counts={counts} totals={totals} meta={data.meta} prefix="m-" /></div></SheetContent></Sheet>
        <Select value={f.sort} onValueChange={v => change(o => ({ ...o, sort: v }))}><SelectTrigger aria-label="Sort by" className="h-10! min-w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="new">Newest first</SelectItem><SelectItem value="few">Fewest applicants</SelectItem><SelectItem value="fit">Best fit</SelectItem></SelectContent></Select>
      </div>
      <Tabs value={f.show} onValueChange={v => change(o => ({ ...o, show: v }))} className="mt-4"><TabsList>{[['todo', 'To apply'], ['applied', 'Applied'], ['skip', 'Skipped']].map(([v, t]) => <TabsTrigger key={v} value={v} className="px-3">{t}<span className="text-muted-foreground">{tabs[v]}</span></TabsTrigger>)}</TabsList></Tabs>
      {failed ? <Empty title="The job list did not load" text="Check your connection and reload the page." /> : !data.updated ? <div className="mt-6 grid gap-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
        : !rows.length ? <Empty title={empty[0]} text={empty[1]}>{f.show === 'todo' && <Button variant="outline" onClick={() => change(o => ({ ...START, show: o.show, sort: o.sort }))}>Reset filters</Button>}</Empty>
          : groups.map(([name, lo, hi]) => { const g = shown.filter(j => hours(j) >= lo && hours(j) < hi); return g.length > 0 && <section key={name} className="mt-6">{name && <h2 className="mb-1 font-semibold">{name}<span className="ml-2 font-normal text-muted-foreground">{rows.filter(j => hours(j) >= lo && hours(j) < hi).length}</span></h2>}{g.map(row)}</section> })}
      {rows.length > limit && <div className="mt-6 flex justify-center"><Button variant="outline" onClick={() => setLimit(l => l + 50)}>Show 50 more</Button></div>}
    </main>
  </div>
}
export const Empty = ({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) => <div className="grid max-w-md justify-items-start gap-2 py-14"><h2 className="text-lg font-semibold">{title}</h2><p className="mb-2 text-muted-foreground">{text}</p>{children}</div>
