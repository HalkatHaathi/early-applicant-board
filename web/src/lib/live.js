// Checks company job feeds from the open page. Same rules as classify() in collect.py.
const LIVE = (() => {
  const rx = {};
  const has = (k, s) => rx[k].test(s);
  const strip = s => { const d = new DOMParser().parseFromString(s || '', 'text/html'); const e = new DOMParser().parseFromString(d.body.textContent, 'text/html'); return e.body.textContent.replace(/\s+/g, ' ').trim(); };
  const setRules = r => { for (const k in r) rx[k] = new RegExp(r[k]); };

  function classify(j) {
    const t = j.title.toLowerCase(), d = (j.desc || '').toLowerCase().replaceAll('*', ''), loc = (j.loc || '').toLowerCase();
    const core = has('CORE', t);
    if (has('NOT_ENG', t) || !(core || has('SOFT', t))) return null;
    const all = (r, s) => [...s.matchAll(r)].map(m => +m[1]);
    const titled = all(/(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d+)?\s*\+?\s*(?:years|yrs)\b/g, t);
    const found = (titled.length ? titled : ['YEARS1', 'YEARS2'].flatMap(k => rx[k] ? all(new RegExp(rx[k], 'g'), d) : [])).filter(y => y <= 15);
    const years = found.length ? Math.min(...found) : null;
    const senior = has('SENIOR', t), junior = has('JUNIOR', t) && !(senior && rx.FIRSTJOB && !has('FIRSTJOB', t));
    let where;
    if (has('INDIA', loc)) where = 'India';
    else if (j.remote || loc.includes('remote'))
      where = has('ELSEWHERE', loc + ' ' + t) || /(authorized to work in|must be (?:based|located) in) (?:the )?(?:us|u\.s|united states)/.test(d) ? 'Remote, region limits' : 'Remote';
    else where = 'On site';
    const noVisa = /(no|not|unable to|cannot|can't|don't|won't)\b[^.]{0,40}(sponsor)|us citizen|u\.s\. citizen/.test(d);
    const visa = noVisa ? 'no' : /(visa sponsorship|sponsor(?:s|ing)? (?:a |your )?visas?|we sponsor|will sponsor)/.test(d) ? 'yes' : null;
    if (where === 'Remote' && d && loc.replace(/remote|global|anywhere|world\s?wide|international|apac|asia|[^a-z]/g, '')) where = 'Remote, region limits';
    let fit = (core ? 35 : 18) + (junior ? 20 : 0) - (senior ? 30 : 0);
    fit += years === null ? 0 : years <= 1 ? 10 : -6 * Math.min(years, 6);
    fit += { India: 35, Remote: 28, 'Remote, region limits': 5, 'On site': 0 }[where];
    fit += visa === 'yes' ? 8 : visa === 'no' && where !== 'India' ? -12 : 0;
    return { fit: Math.max(0, Math.min(100, fit)), years, where, visa, level: junior ? 'Junior' : senior ? 'Senior' : 'Open' };
  }

  const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(r.status); return r.json(); };
  const read = {
    async ashby(s) {
      const d = await get(`https://api.ashbyhq.com/posting-api/job-board/${s}?includeCompensation=true`);
      return d.jobs.filter(j => j.isListed !== false && j.publishedAt).map(j => ({
        title: j.title, loc: [j.location, ...(j.secondaryLocations || []).map(x => x.location)].filter(Boolean).join(' / '),
        remote: j.workplaceType === 'Remote', posted: j.publishedAt, url: j.jobUrl, desc: (j.descriptionPlain || '').replace(/\s+/g, ' '),
        pay: j.compensation?.compensationTierSummary || null, type: j.employmentType }));
    },
    async greenhouse(s) {
      const d = await get(`https://boards-api.greenhouse.io/v1/boards/${s}/jobs`);
      return d.jobs.filter(j => j.first_published).map(j => ({
        title: j.title, loc: j.location?.name || '', remote: /remote/i.test(j.location?.name || ''), posted: j.first_published, url: j.absolute_url,
        pay: null, type: null, more: async () => strip((await get(`https://boards-api.greenhouse.io/v1/boards/${s}/jobs/${j.id}`)).content) }));
    },
    async lever(s) {
      const d = await get(`https://api.lever.co/v0/postings/${s}?mode=json`);
      return d.map(j => ({ title: j.text, loc: j.categories?.location || '', remote: j.workplaceType === 'remote', posted: new Date(j.createdAt).toISOString(), url: j.hostedUrl,
        desc: (j.descriptionPlain || '') + ' ' + (j.lists || []).map(x => strip(x.content)).join(' '), pay: null, type: j.categories?.commitment || null }));
    } };
  const idOf = async u => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(u)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);

  // Returns jobs not in `known` (a Set of urls) posted in the last 30 days.
  async function check(feeds, known, onProgress) {
    const queue = [...feeds], fresh = []; let done = 0, failed = 0;
    const worker = async () => {
      for (let f; (f = queue.shift());) {
        try {
          for (const j of await read[f.ats](f.slug)) {
            if (!j.url || known.has(j.url) || Date.now() - new Date(j.posted) > 30 * 864e5) continue;
            if (!classify({ ...j, desc: '' })) continue;
            if (j.more) j.desc = await j.more();
            const { desc, more, ...rest } = j;
            fresh.push({ ...rest, ...classify(j), id: await idOf(j.url), company: f.company, batch: f.batch, size: f.size, about: f.about,
              source: f.ats[0].toUpperCase() + f.ats.slice(1), reposted: null, live: true });
          }
        } catch { failed++; }
        onProgress?.(++done, feeds.length);
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    return { fresh, failed };
  }
  return { setRules, classify, check, read };
})();
export default LIVE;
