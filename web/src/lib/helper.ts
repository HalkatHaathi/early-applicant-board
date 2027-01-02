import { useCallback, useEffect, useRef, useState } from 'react'
import type { Job } from './board'

export type Bullet = { id: string; text: string }
export type Entry = { id?: string; heading: string; sub: string; place: string; dates: string; bullets: Bullet[] }
export type Profile = { name: string; headline: string; email: string; phone: string; location: string; links: { label: string; url: string }[]; summary: string; sections: { id?: string; title: string; entries: Entry[] }[]; skills: { group: string; items: string[] }[]; updated: number; sources?: { name: string }[] }
export type Line = { source: string; text: string; was: string; check: string[] }
export type Resume = { headline: string; summary: string; summaryCheck: string[]; sections: { id: string; title: string; entries: { id: string; heading: string; sub: string; place: string; dates: string; bullets: Line[] }[] }[]; skills: { group: string; items: string[] }[] }
export type Draft = { id: string; job: Pick<Job, 'id' | 'title' | 'company' | 'url' | 'loc' | 'source' | 'apply' | 'linkedin'>; status: 'queued' | 'working' | 'need_jd' | 'review' | 'ready' | 'applied' | 'failed'; error?: string | null; resume?: Resume; covered?: { need: string; where: string }[]; missing?: string[]; note?: string; dropped?: string[]; jd?: string; created: number; updated: number }
/** The oldest helper that this page can work with. */
export const OLDEST = 2
export type State = { version?: number; profile: Profile | null; parsing: { state: 'none' | 'working' | 'done' | 'failed'; queue?: string[]; notes?: string[]; errors?: { file: string; error: string }[] }; claude: boolean; mindcase: boolean; drafts: Draft[] }

export const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname)
export const MAC_URL = 'http://localhost:4317/'

/** The resume helper on this computer. `state` is null while it is not running or on the public page. */
export function useHelper() {
  const [state, setState] = useState<State | null>(null), [lost, setLost] = useState(false), last = useRef('')
  const refresh = useCallback(async () => {
    if (!LOCAL) return
    try {
      const r = await fetch('/api/state'); if (!r.ok) throw 0
      const t = await r.text(); setLost(false)
      if (t !== last.current) { last.current = t; setState(JSON.parse(t)) }
    } catch { setLost(true) }
  }, [])
  const busy = !!state && (state.parsing.state === 'working' || state.drafts.some(d => d.status === 'queued' || d.status === 'working'))
  useEffect(() => { refresh(); const t = setInterval(refresh, busy ? 2000 : 8000); return () => clearInterval(t) }, [refresh, busy])
  const post = useCallback(async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch('/api/' + path, { method: 'POST', headers: { 'X-Board': '1', ...headers }, body: body instanceof Blob ? body : JSON.stringify(body) }).catch(() => { throw new Error('The helper is not answering. Start it again on your Mac.') })
    const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'That did not work.')
    await refresh()
  }, [refresh])
  return { state, lost, post, refresh }
}
export type Helper = ReturnType<typeof useHelper>

/** The page where this job takes applications, as directly as its link allows. */
export function applyLink(j: Draft['job']): [string, string] {
  const u = new URL(j.url), base = (u.origin + u.pathname).replace(/\/$/, ''), h = u.hostname
  if (h === 'jobs.ashbyhq.com') return [base.endsWith('/application') ? base : base + '/application', 'Apply on company site']
  if (h === 'jobs.lever.co') return [base.endsWith('/apply') ? base : base + '/apply', 'Apply on company site']
  if (h.endsWith('linkedin.com')) return j.apply ? [j.apply, 'Apply on company site'] : [j.url, 'Apply on LinkedIn']
  if (h === 'news.ycombinator.com') return [j.url, 'Open post to apply']
  return [j.url, h.endsWith('ycombinator.com') ? 'Apply on YC' : 'Apply on company site']
}
