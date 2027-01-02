import { ArrowLeft, Check, CircleAlert, Download, ExternalLink, Loader2, RotateCcw, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ago, safe, type Marks } from '@/lib/board'
import type { Draft, Helper } from '@/lib/helper'
import { cn } from '@/lib/utils'
import { Empty } from './Jobs'
import { Setup } from './Setup'

const LABEL: Record<Draft['status'], [string, string]> = {
  queued: ['Waiting', ''], working: ['Tailoring', ''], need_jd: ['Needs description', 'bg-hot text-hot-foreground'], review: ['To review', 'bg-hot text-hot-foreground'],
  ready: ['Ready to send', 'bg-good text-good-foreground'], applied: ['Applied', ''], failed: ['Did not finish', 'bg-destructive/10 text-destructive'] }
const Status = ({ d }: { d: Draft }) => <Badge variant="secondary" className={cn('rounded-md font-normal', LABEL[d.status][1])}>{(d.status === 'working' || d.status === 'queued') && <Loader2 className="animate-spin" />}{LABEL[d.status][0]}</Badge>
const fail = (e: unknown) => { toast.error((e as Error).message) }

export function Resumes({ helper, id, marks, onApplied }: { helper: Helper; id?: string; marks: Marks; onApplied: (id: string) => void }) {
  const { state, lost } = helper
  if (!state) return <main className="mx-auto grid max-w-3xl gap-6 px-4 pt-8 md:px-7"><h2 className="text-2xl font-semibold tracking-tight">Resumes</h2><Setup marks={marks} /></main>
  const d = id && state.drafts.find(x => x.id === id)
  if (d) return <Review key={d.id} {...{ d, helper, onApplied }} />
  const groups: [string, Draft['status'][]][] = [['Needs you', ['review', 'need_jd', 'failed']], ['In progress', ['working', 'queued']], ['Ready to send', ['ready']], ['Applied', ['applied']]]
  return <main className="mx-auto max-w-3xl px-4 pt-8 pb-20 md:px-7">
    <h2 className="text-2xl font-semibold tracking-tight">Resumes</h2>
    {lost && <Alert className="mt-4"><CircleAlert /><AlertTitle>The helper is not answering</AlertTitle><AlertDescription>Double-click start.command again to continue.</AlertDescription></Alert>}
    {!state.drafts.length ? <Empty title="No tailored resumes yet" text={state.profile ? 'Press “Tailor resume” on a job. It works in the background and waits here for your review.' : 'Upload your resume first. Then press “Tailor resume” on any job.'}><Button asChild><a href={state.profile ? '#jobs' : '#profile'}>{state.profile ? 'Browse jobs' : 'Upload resume'}</a></Button></Empty>
      : groups.map(([name, st]) => { const g = state.drafts.filter(x => st.includes(x.status)); return g.length > 0 && <section key={name} className="mt-7"><h3 className="mb-1 font-semibold">{name}<span className="ml-2 font-normal text-muted-foreground">{g.length}</span></h3>
        {g.map(x => <a key={x.id} href={'#resumes/' + x.id} className="-mx-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border-b px-3 py-3.5 transition-colors last:border-b-0 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"><span className="min-w-0 flex-1 basis-60"><span className="block font-medium">{x.job.title}</span><span className="text-sm text-muted-foreground">{x.job.company}, updated {ago(x.updated * 1000)}</span></span><Status d={x} /></a>)}</section> })}
  </main>
}

/** Fills the company's own form in a Chrome window on this Mac. The person always submits it there. */
function ApplyPanel({ d, helper }: { d: Draft; helper: Helper }) {
  const a = d.apply, [answers, setAnswers] = useState<Record<string, string>>({}), working = a?.status === 'working'
  const url = d.job.url, onLinkedIn = /linkedin\.com/.test(url) && !d.job.apply
  const fill = (fresh: boolean) => helper.post(`drafts/${d.id}/fill`, { fresh }).catch(fail)
  const typed = Object.entries(answers).filter(([, v]) => v.trim())
  const remember = async () => {
    const old = (helper.state?.answers || []).filter(x => !typed.some(([q]) => q === x.question))
    try { await helper.post('answers', { answers: [...old, ...typed.map(([question, answer]) => ({ question, answer }))] }); setAnswers({}); await fill(false) } catch (e) { fail(e) }
  }
  return <section className="mt-6 rounded-xl border p-5" aria-label="Application">
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3"><div className="min-w-0 flex-1 basis-72"><h3 className="font-semibold">Application</h3><p className="text-sm text-muted-foreground">{onLinkedIn ? 'This job takes applications on LinkedIn, which doesn’t allow tools to fill forms. Download the PDF and apply there.' : a?.status === 'ready' ? 'The form is filled in the Chrome window. Check every field, finish what’s left, then press Submit there. Keep the helper’s Terminal window open until you have, or the form closes.' : 'Opens the company’s form in a Chrome window, fills it in and attaches this resume. You check it and submit. Some sites receive the PDF as soon as it’s attached.'}</p></div>
      {!onLinkedIn && !working && <div className="flex flex-wrap gap-2">{(a?.status === 'ready' || a?.status === 'no_form') && <Button variant={a.status === 'no_form' ? 'default' : 'outline'} onClick={() => fill(false)}>Fill the open page</Button>}<Button variant={a?.status === 'ready' || a?.status === 'no_form' ? 'outline' : 'default'} onClick={() => fill(true)}>{a && a.status !== 'failed' ? 'Start over' : 'Fill application'}</Button></div>}</div>
    {working && <p role="status" className="mt-4 flex items-center gap-3 text-sm"><Loader2 className="size-4 animate-spin text-primary" aria-hidden />Filling the form in Chrome. Leave that window alone until this is done, usually under a minute.</p>}
    {a?.status === 'failed' && <Alert variant="destructive" className="mt-4"><TriangleAlert /><AlertTitle>The form was not filled</AlertTitle><AlertDescription>{a.error}</AlertDescription></Alert>}
    {a?.status === 'no_form' && <Alert className="mt-4"><CircleAlert /><AlertTitle>No application form on this page yet</AlertTitle><AlertDescription>In the Chrome window, sign in if it asks, or press the site’s own Apply button. When you see the form, come back and press “Fill the open page”. Do the same for each step of a longer form.</AlertDescription></Alert>}
    {a?.status === 'ready' && <div className="mt-5 grid gap-6 lg:grid-cols-2">
      <div><h4 className="mb-2 text-sm font-semibold">Filled<span className="ml-2 font-normal text-muted-foreground">{a.filled?.length || 0}</span></h4><dl className="grid gap-2.5 text-sm">{a.filled?.map((x, i) => <div key={i}><dt className="text-muted-foreground">{x.label}{x.written && <Badge variant="secondary" className="ml-2 rounded-md bg-hot font-normal text-hot-foreground">Draft, read it</Badge>}{x.site && <Badge variant="secondary" className="ml-2 rounded-md bg-hot font-normal text-hot-foreground">Filled by the site, check it</Badge>}</dt><dd className="break-words whitespace-pre-wrap">{x.value}</dd></div>)}</dl></div>
      <div><h4 className="mb-2 text-sm font-semibold">Left for you<span className="ml-2 font-normal text-muted-foreground">{a.left?.length || 0}</span></h4>{a.left?.length ? <div className="grid gap-3 text-sm">{a.left.map((x, i) => <Label key={i} className="grid gap-1 font-normal"><span>{x.label}{x.required && <span className="text-hot-foreground"> (required)</span>}</span><span className="text-[13px] text-muted-foreground">{x.why}</span>{!/attach|agree|did not accept|personal/i.test(x.why) && <Input value={answers[x.label] ?? ''} placeholder="Your answer, saved for next time" onChange={e => setAnswers({ ...answers, [x.label]: e.target.value })} className="h-8" />}</Label>)}
        <Button variant="outline" size="sm" className="justify-self-start" disabled={!typed.length} onClick={remember}>Save answers and fill them in</Button></div> : <p className="text-sm text-muted-foreground">Nothing. Still check the form before you submit.</p>}</div></div>}
  </section>
}

function Review({ d, helper, onApplied }: { d: Draft; helper: Helper; onApplied: (id: string) => void }) {
  const r = d.resume, [jd, setJd] = useState(''), [askText, setAsk] = useState(''), [making, setMaking] = useState(false)
  const initial = () => ({ headline: r?.headline || '', summary: r?.summary || '', bullets: Object.fromEntries(r?.sections.flatMap(s => s.entries.flatMap(e => e.bullets.map(b => [b.source, b.text]))) || []) as Record<string, string> })
  const [v, setV] = useState(initial), busy = d.status === 'queued' || d.status === 'working', dirty = !!r && JSON.stringify(v) !== JSON.stringify(initial())
  useEffect(() => { setV(initial()) }, [d.updated])
  const act = (what: string, body: unknown = {}) => helper.post(`drafts/${d.id}/${what}`, body)
  const save = () => act('save', v)
  const remove = async () => { try { await act('delete'); location.hash = 'resumes'; toast('Tailored resume deleted') } catch (e) { fail(e) } }
  const approve = async () => { try { if (dirty) await save(); await act('status', { status: 'ready' }); toast.success('Approved. You can fill the application now.') } catch (e) { fail(e) } }
  const download = async () => {
    setMaking(true)
    try {
      const res = await fetch(`/api/drafts/${d.id}/resume.pdf`)
      if (res.status === 501) { toast('Choose “Save as PDF” in the print window.'); (document.getElementById('preview') as HTMLIFrameElement).contentWindow?.print() }
      else if (!res.ok) throw new Error('The PDF was not made. Try again.')
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = /filename="(.+?)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'resume.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4) }
    } catch (e) { fail(e) }
    setMaking(false)
  }
  const again = <form className="grid gap-2" onSubmit={async e => { e.preventDefault(); try { if (dirty) await save(); await act('again', { ask: askText }); setAsk('') } catch (x) { fail(x) } }}>
    <Label htmlFor="ask">Ask for a change</Label><Textarea id="ask" value={askText} onChange={e => setAsk(e.target.value)} placeholder="For example: lead with the RAG project, shorten the summary" /><Button variant="outline" className="justify-self-start" disabled={!askText.trim()}><RotateCcw />Rewrite</Button></form>
  const check = (list?: string[]) => !!list?.length && <p className="mt-1 flex gap-1.5 text-sm text-hot-foreground"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />Not in your original line: {list.join(', ')}. Correct it or confirm it’s true.</p>
  const pending = !!r && (r.summaryCheck.length > 0 || r.sections.some(s => s.entries.some(e => e.bullets.some(b => b.check.length))))
  return <main className="mx-auto max-w-[1360px] px-4 pt-5 pb-20 md:px-7">
    <Button variant="ghost" size="sm" asChild className="-ml-3 text-muted-foreground"><a href="#resumes"><ArrowLeft />All resumes</a></Button>
    <div className="mt-2 flex flex-wrap items-start gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-80"><h2 className="text-2xl font-semibold tracking-tight text-pretty">{d.job.title}</h2><p className="mt-1 flex flex-wrap items-center gap-2 text-muted-foreground">{d.job.company}{d.job.loc && `, ${d.job.loc}`}<Status d={d} /></p></div>
      <div className="flex flex-wrap gap-2">
        {r && !busy && d.status === 'review' && <Button onClick={approve} disabled={pending && !dirty}><Check />Approve</Button>}
        {r && !busy && d.status !== 'review' && <Button variant="outline" onClick={download} disabled={making}>{making ? <Loader2 className="animate-spin" /> : <Download />}Download PDF</Button>}
        <Button variant="outline" asChild><a href={safe(d.job.url)} target="_blank" rel="noopener">Open job<ExternalLink /></a></Button>
        {d.status === 'ready' && <Button variant="outline" onClick={async () => { try { await act('status', { status: 'applied' }); onApplied(d.id); toast.success('Marked as applied') } catch (e) { fail(e) } }}><Check />I applied</Button>}
        {!busy && <Button variant="ghost" size="icon" aria-label="Delete this tailored resume" title="Delete" onClick={remove}><Trash2 /></Button>}
      </div>
    </div>
    {d.status === 'failed' && <Alert variant="destructive" className="mt-5"><TriangleAlert /><AlertTitle>This one did not finish</AlertTitle><AlertDescription>{d.error}<Button variant="outline" size="sm" className="mt-2 text-foreground" onClick={() => act('again').catch(fail)}>Try again</Button></AlertDescription></Alert>}
    {busy && <p role="status" className="mt-8 flex items-center gap-3"><Loader2 className="size-5 animate-spin text-primary" aria-hidden />{d.status === 'queued' ? 'Waiting for its turn.' : 'Reading the job and tailoring your resume. This usually takes a minute or two, and you can leave this page.'}</p>}
    {d.status === 'need_jd' && <form className="mt-6 grid max-w-3xl gap-3" onSubmit={async e => { e.preventDefault(); try { await act('jd', { jd }) } catch (x) { fail(x) } }}><Label htmlFor="jd" className="text-base">Paste the job description</Label><p className="text-muted-foreground">This job’s page can’t be read automatically. Open the job, copy the description and paste it here.</p><Textarea id="jd" value={jd} onChange={e => setJd(e.target.value)} className="min-h-64" /><Button className="justify-self-start" disabled={jd.trim().length < 100}>Tailor resume</Button></form>}
    {r && (d.status === 'ready' || d.status === 'applied') && <ApplyPanel d={d} helper={helper} />}
    {r && !busy && d.status !== 'need_jd' && <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="grid content-start gap-7">
        {d.note && <p className="max-w-[65ch]">{d.note}</p>}
        <div className="grid gap-5 sm:grid-cols-2">
          {!!d.covered?.length && <div><h3 className="mb-1.5 font-semibold">What you show</h3><ul className="grid gap-1.5 text-sm">{d.covered.map((c, i) => <li key={i} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /><span>{c.need}<span className="block text-muted-foreground">{c.where.replace(/\s*\(?\b(?:s\d+e\d+|s\d+|b\d+)\b\)?,?/g, '').trim()}</span></span></li>)}</ul></div>}
          {!!d.missing?.length && <div><h3 className="mb-1.5 font-semibold">What they want that you don’t show</h3><ul className="grid gap-1.5 text-sm">{d.missing.map((m, i) => <li key={i} className="flex gap-2"><CircleAlert className="mt-0.5 size-4 shrink-0 text-hot-foreground" aria-hidden />{m}</li>)}</ul></div>}
        </div>
        <section className="grid gap-5"><h3 className="text-lg font-semibold">Edit the text</h3>
          <Label className="grid gap-1.5">Headline<Textarea value={v.headline} onChange={e => setV({ ...v, headline: e.target.value })} className="min-h-0 font-normal" /></Label>
          <div><Label className="grid gap-1.5">Summary<Textarea value={v.summary} onChange={e => setV({ ...v, summary: e.target.value })} className="min-h-0 font-normal" /></Label>{check(r.summaryCheck)}</div>
          {r.sections.map(s => s.entries.filter(e => e.bullets.length).map(e => <fieldset key={e.id} className="grid gap-3"><legend className="mb-2 font-medium">{e.heading}<span className="font-normal text-muted-foreground">{e.sub && `, ${e.sub}`}</span></legend>
            {e.bullets.map((b, i) => <div key={b.source}><Textarea aria-label={`Point ${i + 1}, ${e.heading}`} value={v.bullets[b.source] ?? ''} placeholder="Left out" onChange={x => setV({ ...v, bullets: { ...v.bullets, [b.source]: x.target.value } })} className={cn('min-h-0', b.check.length && 'border-hot-foreground')} />{check(b.check)}{b.was !== b.text && <p className="mt-1 text-[13px] text-muted-foreground">Your original: {b.was}</p>}</div>)}</fieldset>))}
        </section>{again}
      </div>
      <div className="lg:sticky lg:top-20 lg:self-start"><div className="mb-2 flex min-h-9 items-center justify-between gap-3"><h3 className="font-semibold">Preview</h3>{(dirty || pending) && <div className="flex gap-2">{dirty && <Button size="sm" variant="ghost" onClick={() => setV(initial())}>Discard</Button>}<Button size="sm" variant={dirty ? 'default' : 'outline'} onClick={() => save().then(() => toast.success('Saved'), fail)}>{dirty ? 'Save changes' : 'The numbers are right'}</Button></div>}</div>
        <iframe id="preview" title="Resume preview" src={`/api/drafts/${d.id}/resume.html?v=${d.updated}`} className="h-[80dvh] w-full rounded-lg border bg-background" /></div>
    </div>}
  </main>
}
