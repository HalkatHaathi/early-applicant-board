import { FileUp, Loader2, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ago, type Marks } from '@/lib/board'
import type { Entry, Helper, Profile } from '@/lib/helper'
import { cn } from '@/lib/utils'
import { Setup } from './Setup'

const Shell = ({ children }: { children: React.ReactNode }) => <main className="mx-auto grid max-w-3xl gap-6 px-4 pt-8 pb-24 md:px-7">{children}</main>

function Upload({ helper, compact }: { helper: Helper; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), p = helper.state!.parsing, working = p.state === 'working'
  const send = async (file?: File) => { if (!file) return; try { await helper.post('resume', file, { 'X-Filename': encodeURIComponent(file.name) }) } catch (e) { toast.error((e as Error).message) } if (input.current) input.current.value = '' }
  return <div className="grid gap-3">
    <div onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); if (!working) send(e.dataTransfer.files[0]) }}
      className={cn('flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-input p-6 transition-colors', !compact && 'py-12', over && 'border-primary bg-accent')}>
      {working ? <><Loader2 className="size-5 animate-spin text-primary" aria-hidden /><p role="status"><span className="font-medium">Reading {p.file}</span><span className="block text-sm text-muted-foreground">This usually takes a minute or two.</span></p></>
        : <><FileUp className="size-5 text-muted-foreground" aria-hidden /><p className="flex-1"><span className="font-medium">{compact ? 'Upload a newer resume' : 'Drop your latest resume here'}</span><span className="block text-sm text-muted-foreground">PDF, Word, text or LaTeX. {compact ? 'It replaces everything below, including what you added.' : 'It stays on this Mac, except for what Claude reads.'}</span></p>
          <Button variant={compact ? 'outline' : 'default'} onClick={() => input.current?.click()}>Choose file</Button></>}
      <input ref={input} type="file" hidden accept=".pdf,.docx,.doc,.rtf,.txt,.md,.tex" onChange={e => send(e.target.files?.[0])} />
    </div>
    {p.state === 'failed' && <Alert variant="destructive"><TriangleAlert /><AlertTitle>That resume was not read</AlertTitle><AlertDescription>{p.error}</AlertDescription></Alert>}
  </div>
}

const Field = ({ label, value, onChange, wide }: { label: string; value: string; onChange: (v: string) => void; wide?: boolean }) => <div className={cn('grid gap-1.5', wide && 'sm:col-span-2')}><Label className="grid gap-1.5">{label}<Input value={value} onChange={e => onChange(e.target.value)} className="font-normal" /></Label></div>

const BLANK = (): Entry => ({ heading: '', sub: '', place: '', dates: '', bullets: [] })
/** What the fields and buttons are called in each kind of section. */
function words(title: string) {
  const t = title.toLowerCase()
  if (/educat|school|academ/.test(t)) return { one: 'education', heading: 'School', sub: 'Degree' }
  if (/project/.test(t)) return { one: 'project', heading: 'Project', sub: 'Tools or detail' }
  if (/experience|employ|work|intern/.test(t)) return { one: 'experience', heading: 'Company', sub: 'Role' }
  return { one: 'entry', heading: 'Name', sub: 'Detail' }
}
const COMMON = ['Experience', 'Education', 'Projects', 'Achievements', 'Certifications', 'Leadership', 'Publications', 'Volunteering']
const AddButton = ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => <Button variant="outline" size="sm" className="justify-self-start" onClick={onClick}><Plus />{children}</Button>
const Remove = ({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) => <Button variant="ghost" size="icon" className={cn('text-muted-foreground', className)} aria-label={label} title={label} onClick={onClick}><Trash2 /></Button>

function AddSection({ taken, onAdd }: { taken: string[]; onAdd: (t: string) => void }) {
  const [name, setName] = useState(''), has = (t: string) => taken.some(x => x.trim().toLowerCase() === t.trim().toLowerCase())
  const add = (t: string) => { if (t.trim() && !has(t)) { onAdd(t.trim()); setName('') } }
  return <Card><CardHeader><CardTitle>Add a section</CardTitle><CardDescription>Pick one or type your own name.</CardDescription></CardHeader><CardContent className="grid gap-4">
    <div className="flex flex-wrap gap-2">{COMMON.filter(c => !taken.some(t => t.toLowerCase().includes(c.toLowerCase().replace(/s$/, '')))).map(c => <AddButton key={c} onClick={() => add(c)}>{c}</AddButton>)}</div>
    <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); add(name) }}><Input aria-label="Section name" placeholder="Section name" value={name} onChange={e => setName(e.target.value)} className="max-w-xs" /><Button variant="outline" disabled={!name.trim() || has(name)}>{has(name) ? 'Already there' : 'Add section'}</Button></form>
  </CardContent></Card>
}

const USUAL = ['Which countries can you work in without visa sponsorship?', 'Will you need visa sponsorship now or later?', 'When can you start?', 'What is your notice period?', 'What salary do you expect?', 'Are you willing to relocate?', 'How did you hear about us?']
/** What a resume can't answer. Applications use these, and leave a question blank when it isn't here. */
function Answers({ helper }: { helper: Helper }) {
  const saved = helper.state!.answers, full = () => [...saved, ...USUAL.filter(q => !saved.some(x => x.question === q)).map(question => ({ question, answer: '' }))]
  const [rows, setRows] = useState(full), [dirty, setDirty] = useState(false)
  useEffect(() => { if (!dirty) setRows(full()) }, [JSON.stringify(saved), dirty])
  const set = (fn: (r: typeof rows) => typeof rows) => { setDirty(true); setRows(fn) }
  const save = async () => { try { await helper.post('answers', { answers: rows.filter(x => x.question.trim() && x.answer.trim()) }); setDirty(false); toast.success('Answers saved') } catch (e) { toast.error((e as Error).message) } }
  return <Card id="answers"><CardHeader><CardTitle>Saved answers</CardTitle><CardDescription>Used when filling applications. Anything you leave empty stays blank in the form for you to answer.</CardDescription></CardHeader><CardContent className="grid gap-4">
    {rows.map((x, i) => USUAL.includes(x.question) ? <Label key={i} className="grid gap-1.5">{x.question}<Input className="font-normal" value={x.answer} onChange={e => set(r => r.map((y, k) => k === i ? { ...y, answer: e.target.value } : y))} /></Label>
      : <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><Input aria-label={`Question ${i + 1}`} placeholder="Question" value={x.question} onChange={e => set(r => r.map((y, k) => k === i ? { ...y, question: e.target.value } : y))} /><Input aria-label={`Answer ${i + 1}`} placeholder="Your answer" value={x.answer} onChange={e => set(r => r.map((y, k) => k === i ? { ...y, answer: e.target.value } : y))} /><Remove label={`Remove question ${i + 1}`} onClick={() => set(r => r.filter((_, k) => k !== i))} /></div>)}
    <div className="flex flex-wrap gap-2"><AddButton onClick={() => set(r => [...r, { question: '', answer: '' }])}>Add question</AddButton><Button size="sm" disabled={!dirty} onClick={save}>Save answers</Button></div></CardContent></Card>
}

export function ProfilePage({ helper, marks }: { helper: Helper; marks: Marks }) {
  const { state, post } = helper, [p, setP] = useState<Profile | null>(null), [dirty, setDirty] = useState(false), [key, setKey] = useState('')
  useEffect(() => { if (!dirty) setP(state?.profile ? structuredClone(state.profile) : null) }, [state?.profile, dirty])
  useEffect(() => { if (state?.parsing.state === 'working') setDirty(false) }, [state?.parsing.state])
  if (!state) return <Shell><h2 className="text-2xl font-semibold tracking-tight">Profile</h2><Setup marks={marks} /></Shell>
  const added = (id: string) => setTimeout(() => { const el = document.getElementById(id); el?.scrollIntoView({ block: 'center' }); el?.querySelector('input')?.focus({ preventScroll: true }) }, 50)
  const undoable = (text: string, fn: (d: Profile) => void) => { const before = p!; edit(fn); toast(text, { action: { label: 'Undo', onClick: () => { setP(before); setDirty(true) } } }) }
  const edit = (fn: (d: Profile) => void) => setP(o => { const d = structuredClone(o!); fn(d); setDirty(true); return d })
  const save = async () => { try { await post('profile', { profile: p }); setDirty(false); toast.success('Profile saved') } catch (e) { toast.error((e as Error).message) } }
  const entry = (s: number, n: number): [Entry, (fn: (e: Entry) => void) => void] => [p!.sections[s].entries[n], fn => edit(d => fn(d.sections[s].entries[n]))]
  return <Shell>
    <div><h2 className="text-2xl font-semibold tracking-tight">Profile</h2><p className="mt-1 text-muted-foreground">{p ? `Every tailored resume uses only what is written here. Last saved ${ago(p.updated * 1000)}.` : 'Upload your resume once. Every tailored version is built from it.'}</p></div>
    {!state.claude && <Alert variant="destructive"><TriangleAlert /><AlertTitle>Claude Code was not found on this Mac</AlertTitle><AlertDescription>Install it and sign in with your Claude account, then restart the helper.</AlertDescription></Alert>}
    <Upload helper={helper} compact={!!p} />
    {p && <>
      <Card><CardHeader><CardTitle>Contact</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" value={p.name} onChange={v => edit(d => { d.name = v })} /><Field label="Location" value={p.location} onChange={v => edit(d => { d.location = v })} />
        <Field label="Email" value={p.email} onChange={v => edit(d => { d.email = v })} /><Field label="Phone" value={p.phone} onChange={v => edit(d => { d.phone = v })} />
        {p.links.map((l, i) => <div key={i} id={`link-${i}`} className="flex items-end gap-2 sm:col-span-2"><div className="w-1/3"><Field label="Link name" value={l.label} onChange={v => edit(d => { d.links[i].label = v })} /></div><div className="flex-1"><Field label="Address" value={l.url} onChange={v => edit(d => { d.links[i].url = v })} /></div><Remove label={`Remove link ${l.label}`} onClick={() => undoable('Link removed', d => { d.links.splice(i, 1) })} /></div>)}
        <AddButton onClick={() => { edit(d => { d.links.push({ label: '', url: 'https://' }) }); added(`link-${p.links.length}`) }}>Add link</AddButton>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>About you</CardTitle><CardDescription>Optional. Tailored resumes write their own short version from your facts.</CardDescription></CardHeader><CardContent className="grid gap-4">
        <Field label="Headline" value={p.headline} onChange={v => edit(d => { d.headline = v })} /><Label className="grid gap-1.5">Summary<Textarea value={p.summary} onChange={e => edit(d => { d.summary = e.target.value })} className="min-h-0 font-normal" /></Label></CardContent></Card>
      {p.sections.map((s, si) => <Card key={si} id={`sec-${si}`}><CardHeader className="flex flex-row items-center gap-2"><CardTitle className="flex-1"><Input aria-label="Section name" value={s.title} onChange={e => edit(d => { d.sections[si].title = e.target.value })} className="-ml-3 h-9 max-w-sm border-transparent text-base font-semibold shadow-none hover:border-input md:text-base" /></CardTitle><Remove label={`Remove section ${s.title}`} onClick={() => undoable(`${s.title || 'Section'} removed`, d => { d.sections.splice(si, 1) })} /></CardHeader><CardContent className="grid gap-8">
        {s.entries.map((_, ei) => { const [e, set] = entry(si, ei), w = words(s.title); return <div key={ei} id={`e-${si}-${ei}`} className="grid gap-3 border-b pb-8 sm:grid-cols-2">
          <Field label={w.heading} value={e.heading} onChange={v => set(x => { x.heading = v })} /><Field label="Dates" value={e.dates} onChange={v => set(x => { x.dates = v })} />
          <Field label={words(s.title).sub} value={e.sub} onChange={v => set(x => { x.sub = v })} /><Field label="Place" value={e.place} onChange={v => set(x => { x.place = v })} />
          <div className="grid gap-2 sm:col-span-2">{e.bullets.map((b, bi) => <div key={b.id || bi} className="flex gap-2"><Textarea aria-label={`Point ${bi + 1}, ${e.heading}`} value={b.text} onChange={ev => set(x => { x.bullets[bi].text = ev.target.value })} className="min-h-0" /><Button variant="ghost" size="icon" aria-label={`Remove point ${bi + 1}, ${e.heading}`} onClick={() => set(x => { x.bullets.splice(bi, 1) })}><Trash2 /></Button></div>)}
            <Button variant="ghost" size="sm" className="justify-self-start text-primary" onClick={() => set(x => { x.bullets.push({ id: '', text: '' }) })}><Plus />Add point</Button></div>
          <Button variant="ghost" size="sm" className="justify-self-start text-muted-foreground" aria-label={`Remove ${e.heading || 'this ' + w.one}`} onClick={() => undoable(`${e.heading || 'Entry'} removed`, d => { d.sections[si].entries.splice(ei, 1) })}><Trash2 />Remove {w.one}</Button></div> })}
        <AddButton onClick={() => { edit(d => { d.sections[si].entries.push(BLANK()) }); added(`e-${si}-${s.entries.length}`) }}>Add {words(s.title).one}</AddButton>
      </CardContent></Card>)}
      <AddSection taken={p.sections.map(s => s.title)} onAdd={t => { edit(d => { d.sections.push({ title: t, entries: [BLANK()] }) }); added(`e-${p.sections.length}-0`) }} />
      <Card><CardHeader><CardTitle>Skills</CardTitle><CardDescription>Separate skills with commas. A tailored resume never adds one that is missing here.</CardDescription></CardHeader><CardContent className="grid gap-4">
        {p.skills.map((g, i) => <div key={i} id={`skill-${i}`} className="grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)_auto]"><Input aria-label={`Skill group ${i + 1}`} placeholder="Group, such as Languages" value={g.group} onChange={e => edit(d => { d.skills[i].group = e.target.value })} />
          <Textarea key={p.skills.length + g.items.join()} aria-label={`Skills in ${g.group || 'group ' + (i + 1)}`} placeholder="Python, TypeScript, SQL" defaultValue={g.items.join(', ')} onInput={() => setDirty(true)} onBlur={e => { const v = e.target.value.split(',').map(x => x.trim()).filter(Boolean); if (v.join() !== g.items.join()) edit(d => { d.skills[i].items = v }) }} className="min-h-0" />
          <Remove label={`Remove skill group ${g.group}`} onClick={() => undoable('Skill group removed', d => { d.skills.splice(i, 1) })} /></div>)}
        <AddButton onClick={() => { edit(d => { d.skills.push({ group: '', items: [] }) }); added(`skill-${p.skills.length}`) }}>Add skill group</AddButton></CardContent></Card>
    </>}
    {p && <Answers helper={helper} />}
    <Card><CardHeader><CardTitle>LinkedIn job descriptions</CardTitle><CardDescription>{state.mindcase ? 'Your Mindcase key is saved on this Mac, so LinkedIn jobs can be tailored without pasting.' : 'Add your Mindcase key and LinkedIn descriptions load by themselves. Without it, you paste each one. The key is saved only on this Mac.'}</CardDescription></CardHeader>
      <CardContent><form className="flex flex-wrap gap-2" onSubmit={async e => { e.preventDefault(); try { await post('settings', { mindcase: key }); setKey(''); toast.success(key ? 'Key saved on this Mac' : 'Key removed') } catch (x) { toast.error((x as Error).message) } }}>
        <Input type="password" autoComplete="off" aria-label="Mindcase key" placeholder={state.mindcase ? 'Saved. Leave empty to remove' : 'Mindcase key'} value={key} onChange={e => setKey(e.target.value)} className="max-w-xs" /><Button variant="outline" disabled={!key && !state.mindcase}>{state.mindcase && !key ? 'Remove key' : 'Save key'}</Button></form></CardContent></Card>
    {p && <Dialog><DialogTrigger asChild><Button variant="ghost" className="justify-self-start text-destructive">Delete my resume data</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Delete your resume data?</DialogTitle><DialogDescription>This removes your profile, the uploaded file and every tailored resume from this Mac. It can’t be undone.</DialogDescription></DialogHeader>
      <DialogFooter><DialogClose asChild><Button variant="outline">Keep it</Button></DialogClose><DialogClose asChild><Button variant="destructive" onClick={() => { setDirty(false); post('forget', {}).then(() => toast('Resume data deleted'), e => toast.error(e.message)) }}>Delete everything</Button></DialogClose></DialogFooter></DialogContent></Dialog>}
    {dirty && <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background"><div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 md:px-7"><p className="flex-1 text-sm">You have unsaved changes.</p><Button variant="outline" onClick={() => setDirty(false)}>Discard</Button><Button onClick={save}>Save profile</Button></div></div>}
  </Shell>
}
