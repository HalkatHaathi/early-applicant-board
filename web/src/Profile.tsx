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
        : <><FileUp className="size-5 text-muted-foreground" aria-hidden /><p className="flex-1"><span className="font-medium">{compact ? 'Upload a newer resume' : 'Drop your latest resume here'}</span><span className="block text-sm text-muted-foreground">PDF, Word, text or LaTeX. {compact ? 'It replaces the details below.' : 'It stays on this Mac, except for what Claude reads.'}</span></p>
          <Button variant={compact ? 'outline' : 'default'} onClick={() => input.current?.click()}>Choose file</Button></>}
      <input ref={input} type="file" hidden accept=".pdf,.docx,.doc,.rtf,.txt,.md,.tex" onChange={e => send(e.target.files?.[0])} />
    </div>
    {p.state === 'failed' && <Alert variant="destructive"><TriangleAlert /><AlertTitle>That resume was not read</AlertTitle><AlertDescription>{p.error}</AlertDescription></Alert>}
  </div>
}

const Field = ({ label, value, onChange, wide }: { label: string; value: string; onChange: (v: string) => void; wide?: boolean }) => <div className={cn('grid gap-1.5', wide && 'sm:col-span-2')}><Label className="grid gap-1.5">{label}<Input value={value} onChange={e => onChange(e.target.value)} className="font-normal" /></Label></div>

export function ProfilePage({ helper, marks }: { helper: Helper; marks: Marks }) {
  const { state, post } = helper, [p, setP] = useState<Profile | null>(null), [dirty, setDirty] = useState(false), [key, setKey] = useState('')
  useEffect(() => { if (!dirty) setP(state?.profile ? structuredClone(state.profile) : null) }, [state?.profile, dirty])
  useEffect(() => { if (state?.parsing.state === 'working') setDirty(false) }, [state?.parsing.state])
  if (!state) return <Shell><h2 className="text-2xl font-semibold tracking-tight">Profile</h2><Setup marks={marks} /></Shell>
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
        {p.links.map((l, i) => <Field key={i} wide label={l.label || 'Link'} value={l.url} onChange={v => edit(d => { d.links[i].url = v })} />)}
      </CardContent></Card>
      {p.sections.map((s, si) => <Card key={si}><CardHeader><CardTitle>{s.title}</CardTitle></CardHeader><CardContent className="grid gap-8">
        {s.entries.map((_, ei) => { const [e, set] = entry(si, ei); return <div key={ei} className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" value={e.heading} onChange={v => set(x => { x.heading = v })} /><Field label="Dates" value={e.dates} onChange={v => set(x => { x.dates = v })} />
          <Field label="Role or detail" value={e.sub} onChange={v => set(x => { x.sub = v })} /><Field label="Place" value={e.place} onChange={v => set(x => { x.place = v })} />
          <div className="grid gap-2 sm:col-span-2">{e.bullets.map((b, bi) => <div key={b.id || bi} className="flex gap-2"><Textarea aria-label={`Point ${bi + 1}, ${e.heading}`} value={b.text} onChange={ev => set(x => { x.bullets[bi].text = ev.target.value })} className="min-h-0" /><Button variant="ghost" size="icon" aria-label={`Remove point ${bi + 1}, ${e.heading}`} onClick={() => set(x => { x.bullets.splice(bi, 1) })}><Trash2 /></Button></div>)}
            <Button variant="ghost" size="sm" className="justify-self-start text-primary" onClick={() => set(x => { x.bullets.push({ id: '', text: '' }) })}><Plus />Add point</Button></div></div> })}
      </CardContent></Card>)}
      <Card><CardHeader><CardTitle>Skills</CardTitle><CardDescription>Separate skills with commas. A tailored resume never adds one that is missing here.</CardDescription></CardHeader><CardContent className="grid gap-4">
        {p.skills.map((g, i) => <Label key={i} className="grid gap-1.5">{g.group || 'Skills'}<Textarea defaultValue={g.items.join(', ')} onBlur={e => { const v = e.target.value.split(',').map(x => x.trim()).filter(Boolean); if (v.join() !== g.items.join()) edit(d => { d.skills[i].items = v }) }} className="min-h-0 font-normal" /></Label>)}</CardContent></Card>
    </>}
    <Card><CardHeader><CardTitle>LinkedIn job descriptions</CardTitle><CardDescription>{state.mindcase ? 'Your Mindcase key is saved on this Mac, so LinkedIn jobs can be tailored without pasting.' : 'Add your Mindcase key and LinkedIn descriptions load by themselves. Without it, you paste each one. The key is saved only on this Mac.'}</CardDescription></CardHeader>
      <CardContent><form className="flex flex-wrap gap-2" onSubmit={async e => { e.preventDefault(); try { await post('settings', { mindcase: key }); setKey(''); toast.success(key ? 'Key saved on this Mac' : 'Key removed') } catch (x) { toast.error((x as Error).message) } }}>
        <Input type="password" autoComplete="off" aria-label="Mindcase key" placeholder={state.mindcase ? 'Saved. Leave empty to remove' : 'Mindcase key'} value={key} onChange={e => setKey(e.target.value)} className="max-w-xs" /><Button variant="outline" disabled={!key && !state.mindcase}>{state.mindcase && !key ? 'Remove key' : 'Save key'}</Button></form></CardContent></Card>
    {p && <Dialog><DialogTrigger asChild><Button variant="ghost" className="justify-self-start text-destructive">Delete my resume data</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Delete your resume data?</DialogTitle><DialogDescription>This removes your profile, the uploaded file and every tailored resume from this Mac. It can’t be undone.</DialogDescription></DialogHeader>
      <DialogFooter><DialogClose asChild><Button variant="outline">Keep it</Button></DialogClose><DialogClose asChild><Button variant="destructive" onClick={() => { setDirty(false); post('forget', {}).then(() => toast('Resume data deleted'), e => toast.error(e.message)) }}>Delete everything</Button></DialogClose></DialogFooter></DialogContent></Dialog>}
    {dirty && <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background"><div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 md:px-7"><p className="flex-1 text-sm">You have unsaved changes.</p><Button variant="outline" onClick={() => setDirty(false)}>Discard</Button><Button onClick={save}>Save profile</Button></div></div>}
  </Shell>
}
