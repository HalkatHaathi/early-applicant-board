import LIVE from './live.js'

export type Job = {
  id: string; company: string; title: string; loc: string; posted: string; url: string; source: string; fit: number; years: number | null
  where: string; visa: string | null; level: string; pay?: string | null; batch?: string | null; size?: number | null; about?: string | null
  reposted?: string | null; live?: boolean; kind?: 'startup' | 'product' | 'other'; applicants?: number | null; was?: number | null; countAt?: string; linkedin?: string; apply?: string | null
}
export type Mark = { status?: 'applied' | 'skip' | null; at?: string; count?: number | null; label?: string | null; countAt?: string | null; was?: { label: string } | null }
export type Marks = Record<string, Mark>
export type Filters = { role: string; kind: string; off: string[]; yc: boolean; where: string; level: string; age: string; sort: string; show: string; q: string }
export const BOARDS = ['LinkedIn', 'YC jobs', 'Ashby', 'Greenhouse', 'Lever', 'Hacker News']
export const START: Filters = { role: 'tech', kind: 'ok', off: [], yc: false, where: 'me', level: 'ok', age: 'any', sort: 'new', show: 'todo', q: '' }
export const KEY = 'board-filters-3', MARKS = 'board-marks'

export const load = <T extends object>(k: string, d: T): T => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') } } catch { return { ...d } } }
export const store = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); return true } catch { return false } }

export const hours = (j: Job) => Math.max(0, (Date.now() - +new Date(j.posted)) / 36e5)
export const short = (h: number) => h < 1 ? '<1h' : h < 48 ? Math.floor(h) + 'h' : Math.floor(h / 24) + 'd'
export const ago = (t: string | number) => { const m = Math.round((Date.now() - +new Date(t)) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 2880 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago' }
export const safe = (u?: string | null) => /^https:\/\//.test(u || '') ? u! : '#'
/** Your own note wins over the daily LinkedIn figure. */
export const countOf = (j: Job, m?: Mark) => m?.count ?? j.applicants ?? null
export const shownCount = (j: Job, m?: Mark) => String(m?.label ?? m?.count ?? (j.applicants == null ? '' : j.applicants >= 200 ? '200+' : j.applicants <= 25 ? 'Up to 25' : j.applicants))

/** "47", "Over 100 applicants", "Be among the first 25 applicants" */
export function parseCount(s: string) {
  const n = (s.match(/\d[\d,]*/) || [])[0]; if (!n) return null
  const v = +n.replace(/,/g, '')
  return /first|under|fewer|up to|</i.test(s) ? { count: v, label: 'Up to ' + v } : /over|more|\+/i.test(s) ? { count: v, label: v + '+' } : { count: v, label: String(v) }
}

/** The same role is often posted once per city. Those show as one job. */
const roles = new WeakMap<object, string>()
export const roleOf = (j: Pick<Job, 'company' | 'title'>) => { let r = roles.get(j); if (r === undefined) roles.set(j, r = (j.company + '|' + j.title).toLowerCase().replace(/[^\p{L}\p{N}|+#]+/gu, ' ').trim()); return r }

export const passes = (j: Job, f: Filters, anyBoard = false) => (f.age === 'any' || hours(j) <= +f.age * 24)
  && (f.kind === 'all' || j.kind !== 'other')
  && (anyBoard || !f.off.includes(j.source)) && (!f.yc || !!j.batch)
  && (f.where === 'all' || (f.where === 'me' ? j.where === 'India' || j.where === 'Remote' || j.visa === 'yes' || j.visa === 'open' : f.where === 'India' ? j.where === 'India' : j.where === 'India' || j.where === 'Remote'))
  && (f.level === 'all' || (f.level === 'Junior' ? j.level === 'Junior' : j.level !== 'Senior' && !((j.years ?? 0) >= 4)))
  && (!f.q.trim() || [j.company, j.title, j.loc, j.about].join(' ').toLowerCase().includes(f.q.trim().toLowerCase()))

export type Sources = { linkedin: string | null; all?: number; companiesHiring: number; ycJobs?: number; ycOldest?: string | null; feeds: number; boards?: number; boardsRead?: number; boardsOldest?: string | null; perSource?: Record<string, number> }
export type Data = { jobs: Job[]; every?: boolean; meta?: Sources; updated: string | null; checked: { at: number; failed: number } | null }
type Live = { rules: Record<string, string>; feeds: unknown[] }
let live: Live | null = null

const read = async (name: string) => {
  const r = await fetch(name + '?t=' + Math.floor(Date.now() / 6e4), { cache: 'no-cache' }); if (!r.ok) throw new Error(String(r.status))
  const d = await r.json()
  for (const j of d.jobs as Job[]) { if (j.source === 'LinkedIn') j.linkedin = j.url; if (j.applicants != null) j.countAt = d.meta.linkedin }
  return d
}
/** `every` also loads the roles outside AI and software, which are a file of their own. */
export async function loadJobs(prev: Data, every = false): Promise<Data> {
  const [d, more] = await Promise.all([read('jobs.json'), every ? read('more.json') : null])
  if (prev.updated === d.meta.updated && !!prev.every === every) return prev
  if (more) d.jobs.push(...more.jobs)
  const known = new Set(d.jobs.map((j: Job) => j.url))
  return { ...prev, every, meta: d.meta, jobs: [...d.jobs, ...prev.jobs.filter(j => j.live && !known.has(j.url))], updated: d.meta.updated }
}
/** The full list comes from the scheduled refresh. Company feeds can also be read from here directly. */
export async function checkFeeds(prev: Data, every: boolean, onProgress: (a: number, b: number) => void) {
  const d = await loadJobs(prev, every)
  live ??= await (await fetch('live.json')).json() as Live
  LIVE.setRules(live.rules)
  const { fresh, failed } = await LIVE.check(live.feeds as any, new Set(d.jobs.map(j => j.url)) as any, onProgress as any)
  return { data: { ...d, jobs: [...d.jobs, ...fresh as unknown as Job[]], checked: { at: Date.now(), failed } } as Data, fresh: fresh as unknown as Job[] }
}
