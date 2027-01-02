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
import { OLDEST, type Entry, type Helper, type Profile } from '@/lib/helper'
import { cn } from '@/lib/utils'
import { Setup } from './Setup'

const Shell = ({ children }: { children: React.ReactNode }) => <main className="mx-auto grid max-w-3xl gap-6 px-4 pt-8 pb-24 md:px-7">{children}</main>

function Upload({ helper, profile, dirty }: { helper: Helper; profile: Profile | null; dirty: boolean }) {
  const input = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), [mode, setMode] = useState('add'), [first, setFirst] = useState<FileList | null>(null), p = helper.state!.parsing, working = p.state === 'working'
  const send = async (files: FileList | null, how: string) => {
    for (const [i, file] of [...(files || [])].entries()) try { await helper.post('resume', file, { 'X-Filename': encodeURIComponent(file.name), 'X-Mode': how === 'replace' && i === 0 ? 'replace' : 'add' }) } catch (e) { toast.error((e as Error).message) }
    if (input.current) input.current.value = ''
  }
  const choose = (how: string) => { setMode(how); input.current?.click() }
  const take = (files: FileList | null, how: string) => { if (!files?.length) return; if (dirty) { toast.error('Save or discard your changes first.'); return } how === 'replace' ? setFirst(files) : send(files, how) }
  return <div className="grid gap-3">
    <div onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files, 'add') }}
      className={cn('flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-input p-6 transition-colors', !profile && 'py-12', over && 'border-primary bg-accent')}>
      {working ? <><Loader2 className="size-5 animate-spin text-primary" aria-hidden /><p role="status"><span className="font-medium">Reading {p.queue?.join(', ')}</span><span className="block text-sm text-muted-foreground">Usually under a minute for each resume. Editing is paused until this is done.</span></p></>
        : <><FileUp className="size-5 text-muted-foreground" aria-hidden /><p className="min-w-0 flex-1 basis-60"><span className="font-medium">{profile ? 'Add more resumes' : 'Drop your resumes here'}</span><span className="block text-sm text-muted-foreground">{profile ? 'New jobs, projects, points and skills are added to your profile. What’s already there, including your edits, stays.' : 'Add one or several. They’re combined into one profile. PDF, Word, text or LaTeX.'}</span></p>
          <div className="flex flex-wrap gap-2"><Button onClick={() => choose('add')}>Choose files</Button>{profile && <Button variant="ghost" onClick={() => choose('replace')}>Start over</Button>}</div></>}
      <input ref={input} type="file" multiple hidden accept=".pdf,.docx,.doc,.rtf,.txt,.md,.tex" onChange={e => take(e.target.files, mode)} />
    </div>
    {!!profile?.sources?.length && <p className="text-sm break-words text-muted-foreground">Built from: {profile.sources.map(s => s.name).join(', ')}</p>}
    {!!p.errors?.length && <Alert variant="destructive"><TriangleAlert /><AlertTitle>{p.errors.length > 1 ? 'Some resumes were not added' : 'A resume was not added'}</AlertTitle><AlertDescription>{p.errors.map((e, i) => <p key={i}>{e.file}: {e.error}</p>)}</AlertDescription></Alert>}
    {!!p.notes?.length && <Alert><TriangleAlert /><AlertTitle>Your resumes differ here</AlertTitle><AlertDescription>{p.notes.map((n, i) => <p key={i}>{n}</p>)}</AlertDescription></Alert>}
    <Dialog open={!!first} onOpenChange={o => { if (!o) { setFirst(null); if (input.current) input.current.value = '' } }}><DialogContent><DialogHeader><DialogTitle>Replace your whole profile?</DialogTitle><DialogDescription>Your current profile, including everything you added by hand, is replaced by the new file. To keep it, use “Choose files” instead.</DialogDescription></DialogHeader>
      <DialogFooter><Button variant="outline" onClick={() => { setFirst(null); if (input.current) input.current.value = '' }}>Keep it</Button><Button variant="destructive" onClick={() => { const x = first; setFirst(null); send(x, 'replace') }}>Replace profile</Button></DialogFooter></DialogContent></Dialog>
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

export function ProfilePage({ helper, marks }: { helper: Helper; marks: Marks }) {
  const { state, post } = helper, [p, setP] = useState<Profile | null>(null), [dirty, setDirty] = useState(false), [key, setKey] = useState('')
  useEffect(() => { if (!dirty) setP(state?.profile ? structuredClone(state.profile) : null) }, [state?.profile, dirty])
  if (!state) return <Shell><h2 className="text-2xl font-semibold tracking-tight">Profile</h2><Setup marks={marks} /></Shell>
  const added = (id: string) => setTimeout(() => { const el = document.getElementById(id); el?.scrollIntoView({ block: 'center' }); el?.querySelector('input')?.focus({ preventScroll: true }) }, 50)
  const undoable = (text: string, fn: (d: Profile) => void) => { const before = p!; edit(fn); toast(text, { action: { label: 'Undo', onClick: () => { setP(before); setDirty(true) } } }) }
  const edit = (fn: (d: Profile) => void) => setP(o => { const d = structuredClone(o!); fn(d); setDirty(true); return d })
  const save = async () => { try { await post('profile', { profile: p }); setDirty(false); toast.success('Profile saved') } catch (e) { toast.error((e as Error).message) } }
  const entry = (s: number, n: number): [Entry, (fn: (e: Entry) => void) => void] => [p!.sections[s].entries[n], fn => edit(d => fn(d.sections[s].entries[n]))]
  return <Shell>
    <div><h2 className="text-2xl font-semibold tracking-tight">Profile</h2><p className="mt-1 text-muted-foreground">{p ? `Every tailored resume uses only what is written here. Last saved ${ago(p.updated * 1000)}.` : 'Upload your resumes once. Every tailored version is built from them.'}</p></div>
    {!state.claude && <Alert variant="destructive"><TriangleAlert /><AlertTitle>Claude Code was not found on this Mac</AlertTitle><AlertDescription>Install it and sign in with your Claude account, then restart the helper.</AlertDescription></Alert>}
    {(state.version ?? 1) < OLDEST ? <Alert><TriangleAlert /><AlertTitle>Restart the helper to add resumes</AlertTitle><AlertDescription>An update is waiting. Close the helper’s Terminal window, then double-click start.command. Adding a resume before that would replace your whole profile, so it’s turned off.</AlertDescription></Alert> : <Upload helper={helper} profile={p} dirty={dirty} />}
    {p && <fieldset disabled={state.parsing.state === 'working'} className="grid min-w-0 gap-6 disabled:opacity-60">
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
    </fieldset>}
    <Card><CardHeader><CardTitle>LinkedIn job descriptions</CardTitle><CardDescription>{state.mindcase ? 'Your Mindcase key is saved on this Mac, so LinkedIn jobs can be tailored without pasting.' : 'Add your Mindcase key and LinkedIn descriptions load by themselves. Without it, you paste each one. The key is saved only on this Mac.'}</CardDescription></CardHeader>
      <CardContent><form className="flex flex-wrap gap-2" onSubmit={async e => { e.preventDefault(); try { await post('settings', { mindcase: key }); setKey(''); toast.success(key ? 'Key saved on this Mac' : 'Key removed') } catch (x) { toast.error((x as Error).message) } }}>
        <Input type="password" autoComplete="off" aria-label="Mindcase key" placeholder={state.mindcase ? 'Saved. Leave empty to remove' : 'Mindcase key'} value={key} onChange={e => setKey(e.target.value)} className="max-w-xs" /><Button variant="outline" disabled={!key && !state.mindcase}>{state.mindcase && !key ? 'Remove key' : 'Save key'}</Button></form></CardContent></Card>
    {p && <Dialog><DialogTrigger asChild><Button variant="ghost" className="justify-self-start text-destructive">Delete my resume data</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Delete your resume data?</DialogTitle><DialogDescription>This removes your profile, the uploaded file and every tailored resume from this Mac. It can’t be undone.</DialogDescription></DialogHeader>
      <DialogFooter><DialogClose asChild><Button variant="outline">Keep it</Button></DialogClose><DialogClose asChild><Button variant="destructive" onClick={() => { setDirty(false); post('forget', {}).then(() => toast('Resume data deleted'), e => toast.error(e.message)) }}>Delete everything</Button></DialogClose></DialogFooter></DialogContent></Dialog>}
    {dirty && <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background"><div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 md:px-7"><p className="flex-1 text-sm">You have unsaved changes.</p><Button variant="outline" onClick={() => setDirty(false)}>Discard</Button><Button onClick={save}>Save profile</Button></div></div>}
  </Shell>
}
