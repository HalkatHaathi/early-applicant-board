"""Collect fresh startup jobs from public job feeds into jobs.json.

Sources: YC companies marked as hiring (yc-oss list) -> their public Ashby,
Greenhouse or Lever feed; the same companies' pages on YC's own job board;
plus Hacker News "Who is hiring", and LinkedIn jobs from Mindcase
when MINDCASE_API_KEY is set. YC's list shows when a post was last bumped,
so this reads its real creation date instead.
state.json remembers each company's feed and when new descriptions were read.
Usage: python3 -I collect.py [--discover N] [--yc N]
  --discover: companies to look up for a public feed this run
  --yc: YC company job pages to re-read this run, least recently read first
"""
import argparse, concurrent.futures as cf, hashlib, html, json, os, re, threading, time
import urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
LIVE = os.path.join(HERE, "live.json")
SEED = os.path.join(HERE, "feeds.json")  # known company feeds, used when there is no state.json
YC_SEED = os.path.join(HERE, "yc.json")  # a full read of YC pages, used until each page is re-read
STATE, OUT = os.path.join(HERE, "state.json"), os.path.join(HERE, "jobs.json")
YC = "https://raw.githubusercontent.com/yc-oss/api/main/companies/hiring.json"
EXTRA = os.path.join(HERE, "extras.txt")
NOW = datetime.now(timezone.utc)
MORE = os.path.join(HERE, "more.json")  # roles outside AI and software, loaded by the page only when asked for
BOARDS = os.path.join(HERE, "boards.txt")  # thousands of other companies' boards, read in turns
MAX_AGE = 30  # days a job stays on the list
SWEEP = 90  # minutes in which every YC page and every board in boards.txt should be read once
gaps, locks = {}, {}
guard = threading.Lock()


def get(url, gap=0.1, raw=False):
    """GET JSON, spacing requests per host. None on 404; raises on other errors."""
    host = urllib.parse.urlsplit(url).netloc
    with guard:
        lock = locks.setdefault(host, threading.Lock())
    for attempt in range(3):
        with lock:
            wait = gaps.get(host, 0) + gap - time.time()
            if wait > 0:
                time.sleep(wait)
            gaps[host] = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "job-tracker/1.0"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode("utf-8", "replace") if raw else json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 429 or e.code >= 500:
                time.sleep(min(30, int(e.headers.get("Retry-After") or 3 * (attempt + 1))))
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            time.sleep(2)
    raise RuntimeError("gave up: " + host)


def text(s):
    s = html.unescape(html.unescape(s or ""))
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s)).strip()


def iso(v):
    if isinstance(v, (int, float)):
        return datetime.fromtimestamp(v / 1000 if v > 1e11 else v, timezone.utc)
    return datetime.fromisoformat(v.replace("Z", "+00:00")).astimezone(timezone.utc)


def ashby(slug):
    d = get(f"https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true")
    if d is None:
        return None
    out = []
    for j in d.get("jobs", []):
        if j.get("isListed") is False or not j.get("publishedAt"):
            continue
        locs = [j.get("location") or ""] + [x.get("location", "") for x in j.get("secondaryLocations") or []]
        out.append(dict(title=j["title"], loc=" / ".join(filter(None, locs)),
                        remote=j.get("workplaceType") == "Remote", posted=iso(j["publishedAt"]),
                        url=j.get("jobUrl"), desc=text(j.get("descriptionPlain")),
                        pay=(j.get("compensation") or {}).get("compensationTierSummary"),
                        type=j.get("employmentType")))
    return out


def greenhouse(slug):
    d = get(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true")
    if d is None:
        return None
    return [dict(title=j["title"], loc=(j.get("location") or {}).get("name", ""),
                 remote="remote" in (j.get("location") or {}).get("name", "").lower(),
                 posted=iso(j["first_published"]), url=j.get("absolute_url"),
                 desc=text(j.get("content")), pay=None, type=None)
            for j in d.get("jobs", []) if j.get("first_published")]


def lever(slug):
    d = get(f"https://api.lever.co/v0/postings/{slug}?mode=json")
    if not isinstance(d, list):
        return None
    out = []
    for j in d:
        c, p = j.get("categories") or {}, j.get("salaryRange") or {}
        pay = f"{p.get('currency','')} {p['min']:,}–{p['max']:,}" if p.get("min") and p.get("max") else None
        out.append(dict(title=j["text"], loc=c.get("location", ""), remote=j.get("workplaceType") == "remote",
                        posted=iso(j["createdAt"]), url=j.get("hostedUrl"),
                        desc=text(j.get("descriptionPlain")) + " " + " ".join(text(x.get("content")) for x in j.get("lists") or []),
                        pay=pay, type=c.get("commitment")))
    return out


FEEDS = {"ashby": ashby, "greenhouse": greenhouse, "lever": lever}


def domain(c):
    h = urllib.parse.urlsplit(c.get("website") or "").netloc.lower()
    return h[4:] if h.startswith("www.") else h


def slugs(c):
    dom = domain(c)
    raw = [c["slug"], dom.split(".")[0], re.sub(r"[^a-z0-9]+", "", c["name"].lower()),
           re.sub(r"[^a-z0-9]+", "-", c["name"].lower()).strip("-")]
    return [s for s in dict.fromkeys(raw) if len(s) > 2]


def belongs(c, jobs):
    """A feed slug can belong to an unrelated company: require its own name in the posts,
    and for names that are ordinary single words, its web domain too."""
    blob = " ".join(j["desc"] + " " + (j["url"] or "") for j in jobs)
    dom = domain(c)
    if dom and dom in blob.lower():
        return True
    name = c["name"].strip()
    distinctive = bool(re.search(r"[ .\d]|[a-z][A-Z]", name))
    return distinctive and name.lower() in blob.lower()


def discover(c):
    for s in slugs(c):
        for ats, fn in FEEDS.items():
            try:
                jobs = fn(s)
            except Exception:
                return "error", None
            if jobs and belongs(c, jobs):
                return [ats, s], jobs
    return None, None


# ---- what fits: entry-level AI / software / forward deployed, India or open to India ----
CORE = r"forward.deployed|\bfde\b|\bai\b|\bml\b|machine learning|llm|agent|applied|genai"
SOFT = r"software|full.?stack|back.?end|front.?end|founding engineer|product engineer|solutions? engineer|implementation|deployment|member of technical staff|\bsde\b|\bswe\b|data engineer|python|dev.?ops|\bsre\b|site reliability|(?:platform|infrastructure|research|design|growth|security|deployed|cloud|mobile|analytics) engineer|\bios\b|android|developer|data scien"
JUNIOR = r"intern\b|internship|new.?grad|graduate|entry.level|junior|associate|early.career|\bsde.?1\b"
SENIOR = r"senior|\bsr\b|(?<!technical )staff|principal|\blead\b|head of|director|leader\b|manager|\bvp\b|chief|sde.?[234]|architect"
FIRSTJOB = r"intern\b|internship|new.?grad|entry.level|junior|early.career|\bsde.?1\b"  # these win over a senior word in the same title, "associate" does not
YEARS = (r"(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d+)?\s*\+?\s*(?:years|yrs)\.?(?:'|’)?\s+(?:of\s+)?(?:[\w/-]+\s+){0,4}?(?:experience|exp\b|building|working|in\b)",
         r"experience(?:\s+(?:required|level|range|needed))?\s*[:(–-]*\s*(?:minimum|min\.?|at least|of)?\s*(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d+)?\s*\+?\s*(?:years|yrs)\b")
NOT_ENG = r"\bgtm\b|partnerships?\b|\bsales\b|business develop|ai training|fluent speaker|study participant|recruit|talent|marketer|procurement|content editor|video|compliance|\btrainers?\b|annotat|tutor|transcri|linguist|contributor|account exec|sales dev|\bsdr\b|\bbdr\b|marketing|counsel|legal|finance|accountant|office|clinical|nurse|designer|attorney|customer success|mechanical|electrical|manufactur|technician"
INDIA = r"india(?!n)|bengaluru|bangalore|gurgaon|gurugram|mumbai|delhi|hyderabad|pune|chennai|noida"
ELSEWHERE = r"\bus\b|\busa\b|u\.s\.|united states|canada|\buk\b|europe|\beu\b|\bemea\b|latam|north america|san francisco|new york|\bnyc\b|brazil|mexico"


def classify(j, every=False):
    """Place, level and fit of a job, or None when it is not an AI or software role (unless every=True)."""
    t, d, loc = j["title"].lower(), j["desc"].lower().replace("*", ""), j["loc"].lower()
    core = re.search(CORE, t)
    tech = bool(not re.search(NOT_ENG, t) and (core or re.search(SOFT, t)))
    if not tech and not every:
        return None
    titled = [int(x) for x in re.findall(r"(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d+)?\s*\+?\s*(?:years|yrs)\b", t)]
    yrs = titled or [int(x) for r in YEARS for x in re.findall(r, d)]  # a title that names years knows best
    yrs = min((y for y in yrs if y <= 15), default=None)
    yrs = j["years"] if "years" in j else yrs
    junior, senior = bool(re.search(JUNIOR, t)), bool(re.search(SENIOR, t))
    junior = junior and not (senior and not re.search(FIRSTJOB, t))
    if re.search(INDIA, loc):
        where = "India"
    elif j["remote"] or "remote" in loc:
        where = "Remote, region limits" if re.search(ELSEWHERE, loc + " " + t) or re.search(
            r"(authorized to work in|must be (?:based|located) in) (?:the )?(?:us|u\.s|united states)", d) else "Remote"
    else:
        where = "On site"
    no_visa = re.search(r"(no|not|unable to|cannot|can't|don't|won't)\b[^.]{0,40}(sponsor)|us citizen|u\.s\. citizen", d)
    visa = "no" if no_visa else "yes" if re.search(r"(visa sponsorship|sponsor(?:s|ing)? (?:a |your )?visas?|we sponsor|will sponsor)", d) else None
    # a company feed that says "remote" and names a country means remote within it
    if where == "Remote" and j.get("desc") and "news.ycombinator" not in j["url"] and re.sub(
            r"remote|global|anywhere|world\s?wide|international|apac|asia|[^a-z]", "", loc):
        where = "Remote, region limits"
    visa = j["visa"] if "visa" in j else visa
    if visa == "open" and where == "Remote, region limits":
        where = "Remote"
    fit = (35 if core else 18) + (20 if junior else 0) - (30 if senior else 0)
    fit += 10 if yrs is not None and yrs <= 1 else 0 if yrs is None else -6 * min(yrs, 6)
    fit += {"India": 35, "Remote": 28, "Remote, region limits": 5, "On site": 0}[where]
    fit += 12 if visa == "open" else 8 if visa == "yes" else -12 if visa == "no" and where != "India" else 0
    k = dict(fit=max(0, min(100, fit)), years=yrs, where=where, visa=visa,
             level="Junior" if junior else "Senior" if senior else "Open")
    return dict(k, tech=tech) if every else k


def boards_update(wide, minutes, errors, deadline):
    """Reads the next share of boards.txt, least recently read first. Keeps AI and software jobs in India or open to remote."""
    rows = [l.rstrip("\n").split("|") for l in open(BOARDS) if l.strip() and not l.startswith("#")]
    names = {f"{a}:{s}": n or s.replace("-", " ").title() for a, s, n in rows}
    for k in [k for k in wide if k not in names]:
        del wide[k]

    def light(slug):  # without descriptions: those are read only for new jobs that fit
        d = get(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs")
        return [dict(title=j["title"], loc=(j.get("location") or {}).get("name", ""), remote="remote" in (j.get("location") or {}).get("name", "").lower(),
                     posted=iso(j["first_published"]), url=j.get("absolute_url"), desc="", pay=None, id=j["id"]) for j in (d or {}).get("jobs", []) if j.get("first_published")]

    def one(key):
        if time.time() > deadline:
            return key, None
        ats, slug = key.split(":", 1)
        old = {j["url"]: j for j in wide.get(key, {}).get("jobs", [])}
        try:
            out, fresh = [], 0
            for j in (light(slug) if ats == "greenhouse" else FEEDS[ats](slug) or []):
                k = classify(j) if j["url"] and j["posted"] >= NOW - timedelta(days=MAX_AGE) else None
                if not k or k["where"] not in ("India", "Remote"):
                    continue
                if ats == "greenhouse":
                    if j["url"] in old and old[j["url"]]["title"] == j["title"] and not old[j["url"]].get("brief"):
                        j.update(years=old[j["url"]]["years"], visa=old[j["url"]]["visa"], region=old[j["url"]].get("region"))
                    elif k["where"] == "India" and k["level"] == "Senior":  # its description would not change what is shown
                        j.update(years=k["years"], visa=None, region=False)
                    elif fresh >= 40 or time.time() > deadline:  # a very large board: the rest of its descriptions wait for the next turn
                        j.update(years=k["years"], visa=None, region=False, brief=1)
                    else:
                        fresh += 1
                        j["desc"] = text((get(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs/{j['id']}") or {}).get("content"))
                        k = classify(j)
                        j.update(years=k["years"], visa=k["visa"], region=k["where"] == "Remote, region limits")
                    if j["region"]:  # kept so that its description is not read again
                        k["where"] = "Remote, region limits"
                out.append(dict(title=j["title"], loc=j["loc"][:160], remote=j["remote"], posted=j["posted"].isoformat(timespec="minutes"), url=j["url"],
                                pay=j["pay"], years=k["years"], visa=k["visa"], region=k["where"] == "Remote, region limits", **({"brief": 1} if j.get("brief") else {})))
            return key, out
        except Exception as e:
            return key, e
    due = []
    for ats in FEEDS:
        keys = sorted((k for k in names if k.startswith(ats + ":")), key=lambda k: wide.get(k, {}).get("at", ""))
        due.append(keys[:max(20, int(len(keys) * min(0.25, minutes * 1.1 / SWEEP)))])
    failed = 0
    pools = [cf.ThreadPoolExecutor(8) for _ in due]  # one each, so that a slow system does not hold up the others
    for results in [p.map(one, keys) for p, keys in zip(pools, due)]:
        for key, jobs in results:
            if isinstance(jobs, Exception):
                failed += 1
                if key in wide:
                    wide[key]["at"] = NOW.isoformat(timespec="minutes")  # try again on its next turn
            elif jobs is not None:
                wide[key] = dict(at=NOW.isoformat(timespec="minutes"), jobs=jobs)
    if failed:
        errors.append(f"boards: {failed} of {sum(map(len, due))} did not answer")
    print(f"boards: {sum(map(len, due))} due, {failed} failed, {sum(1 for k in names if k in wide)} of {len(names)} read so far")
    return names


YC_GAP = 1.0  # seconds between requests: YC slows down servers that ask faster
YCJ = "https://www.ycombinator.com"
UNIT = dict(minute=1 / 1440, hour=1 / 24, day=1, month=30.4, year=365)


def yc_page(path):
    """Jobs on one ycombinator.com page, with the true creation date."""
    s = get(YCJ + path, YC_GAP, raw=True)
    m = re.search(r'data-page="([^"]+)"', s or "")
    if not m:
        return []
    out = []
    for p in json.loads(html.unescape(m[1]))["props"].get("jobPostings") or []:
        a = re.search(r"(\d+) (minute|hour|day|month|year)", p.get("createdAt") or "")
        days = int(a[1]) * UNIT[a[2]] if a else 0 if "minute" in (p.get("createdAt") or "") else None
        if days is None or p.get("isIncomplete"):
            continue
        y = re.match(r"(\d+)\+", p.get("minExperience") or "")
        v = p.get("visa") or ""
        loc = re.sub(r"\bIN\b(?!, US)", "India", p.get("location") or "")
        if re.search(r"\bindia\b", p["title"], re.I) and "India" not in loc:
            loc = "India / " + loc
        out.append(dict(title=p["title"].strip(), loc=loc, remote="Remote" in loc,
                        posted=(NOW - timedelta(days=days)).isoformat(timespec="minutes"), url=YCJ + p["url"],
                        pay=p.get("salaryRange") or None, type=p.get("type"),
                        years=int(y[1]) if y else 0 if "new grads" in (p.get("minExperience") or "") else None,
                        visa="open" if "not required" in v else "yes" if "sponsor" in v else "no" if "only" in v else None,
                        slug=p["companyUrl"].split("/")[-1], company=p["companyName"]))
    return out


YC_LISTS = ["/jobs", "/jobs/role/software-engineer", "/jobs/role/software-engineer/remote", "/jobs/role/science",
            "/jobs/role/science/remote", "/jobs/role/product-manager", "/jobs/location/india", "/jobs/role/support/remote"]


def yc_update(store, slugs, errors, deadline, lists=True):
    """store: {slug: {"at": last read, "jobs": {url: job}}}. Keeps the first posted estimate."""
    refused = []
    def one(s):
        if len(refused) >= 3 or time.time() > deadline:  # YC is refusing or time is up: the next run reads this page
            return s, None
        try:
            return s, yc_page(f"/companies/{s}/jobs")
        except Exception as e:
            refused.append(s)
            return s, e
    def keep(old, jobs):
        for j in jobs:
            if j["url"] in old:
                j["posted"] = old[j["url"]]["posted"]
        return {j["url"]: j for j in jobs}
    for path in YC_LISTS if lists else []:
        try:
            for j in yc_page(path):
                c = store.setdefault(j["slug"], dict(at="", jobs={}))
                c["jobs"].update(keep(c["jobs"], [j]))
        except Exception:
            errors.append("yc:" + path)
    with cf.ThreadPoolExecutor(2) as ex:
        for s, jobs in ex.map(one, slugs):
            if jobs is None:
                continue
            if isinstance(jobs, Exception):
                errors.append("yc:" + s)
                continue
            store[s] = dict(at=NOW.isoformat(timespec="minutes"), jobs=keep(store.get(s, {}).get("jobs", {}), jobs))


def norm(company, title):
    return re.sub(r"[^a-z0-9]+", "", (company + re.sub(r"[(\[].*?[)\]]", "", title)).lower())


MC = "https://api.mindcase.co/v1"


def mindcase(key, kind=None):
    """LinkedIn jobs with applicant counts, from Mindcase's free "AI jobs in India" list (updated once a day)."""
    def call(path, body=None):
        req = urllib.request.Request(MC + path, data=json.dumps(body).encode() if body else None, headers={
            "Authorization": "Bearer " + key, "Content-Type": "application/json", "User-Agent": "job-tracker/1.0"})
        with urllib.request.urlopen(req, timeout=90) as r:
            return json.load(r)
    job = call("/data/ai-jobs/india/run?wait=true", {"params": dict({"maxResults": 0}, **({"companyTypes": [kind]} if kind else {}))})
    for _ in range(40):
        if job.get("status") == "completed":
            break
        if job.get("status") not in ("running", "queued", "pending", None):
            raise RuntimeError("ended as " + str(job.get("status")))
        time.sleep(3)
        job = dict(call(f"/jobs/{job['job_id']}/results"), job_id=job["job_id"])
    else:
        raise RuntimeError("still running after 2 minutes")
    charged = job.get("usd_charged") or 0
    if not job.get("row_count"):
        return [], charged
    out = []
    rows = call(f"/jobs/{job['job_id']}/download?format=json")
    for r in rows:
        if not (r.get("jobUrl") and r.get("jobTitle") and r.get("companyName") and r.get("postedAt")):
            continue
        remote = "remote" in str(r.get("workplaceType") or "").lower()
        n = r.get("applicants")
        j = dict(title=r["jobTitle"].strip(), company=r["companyName"].strip(), remote=remote,
                        loc=", ".join(filter(None, [r.get("city") or r.get("metro"), "India"])) + (" / Remote" if remote else ""),
                        posted=iso(r["postedAt"]).isoformat(timespec="minutes"), url=r["jobUrl"],
                        desc=text(r.get("description") or ""),
                        apply=r["applyUrl"] if re.match(r"https://(?!([\w-]+\.)?linkedin\.com)", r.get("applyUrl") or "") else None,
                        applicants=int(n) if str(n).isdigit() else None)
        j["k"] = classify(j, every=True)  # descriptions are long, so only what they say is kept
        del j["desc"]
        out.append(j)
    return out, charged


def linkedin(st, errors):
    """Refresh the LinkedIn list every 3 hours and remember each job's earlier count."""
    key, box = os.environ.get("MINDCASE_API_KEY"), st.setdefault("linkedin", {"at": None, "jobs": []})
    if not key:
        return box
    if box["at"] and box.get("v") == 2 and NOW - iso(box["at"]) < timedelta(hours=float(os.environ.get("LINKEDIN_HOURS") or 3)) or box.get("charged"):
        return box
    try:
        t = time.time()
        jobs, charged = mindcase(key)
        for kind, name in (("startup", "Startups (under 200 staff)"), ("product", "Product and tech companies")):
            try:
                some, cost = mindcase(key, name) if not charged else ([], 0)
                charged += cost
                urls = {j["url"] for j in some}
                print(f"linkedin: {len(urls)} of {len(jobs)} are {name}")
                for j in jobs:
                    if j["url"] in urls and len(urls) < len(jobs):
                        j["kind"] = kind
            except Exception as e:
                errors.append(f"linkedin {kind}: " + str(e)[:120])
        if charged:  # the list is meant to be free: stop asking if that ever changes
            box["charged"] = charged
            errors.append(f"linkedin: Mindcase charged ${charged}, no longer asking")
        print(f"linkedin: list read in {time.time() - t:.0f}s")
        old = {j["url"]: j for j in box["jobs"]}
        for j in jobs:
            o = old.get(j["url"])
            j["was"] = o["applicants"] if o and o["applicants"] != j["applicants"] else o.get("was") if o else None
        if jobs:
            box.update(at=NOW.isoformat(timespec="minutes"), jobs=jobs, v=2)
    except Exception as e:
        errors.append("linkedin: " + str(e)[:120])
    return box


def hn():
    u = get("https://hacker-news.firebaseio.com/v0/user/whoishiring.json")
    for sid in u["submitted"][:6]:
        s = get(f"https://hacker-news.firebaseio.com/v0/item/{sid}.json")
        if "who is hiring" in (s.get("title") or "").lower():
            break
    else:
        return [], None
    with cf.ThreadPoolExecutor(8) as ex:
        posts = list(ex.map(lambda k: get(f"https://hacker-news.firebaseio.com/v0/item/{k}.json", 0.03), s.get("kids", [])))
    out = []
    for p in posts:
        if not p or p.get("deleted") or p.get("dead") or not p.get("text"):
            continue
        head = text(re.split(r"<p>", p["text"])[0])
        parts = [x.strip() for x in re.split(r"\s*\|\s*", head) if x.strip()]
        if len(parts) < 3 or re.search(r"seeking (work|freelance)|for hire", head, re.I):
            continue
        role = next((x for x in parts[1:] if re.search(CORE + "|" + SOFT + r"|engineer|developer", x, re.I)), None)
        if not role:  # the post names no role in its first line: keep it, and let its text say what it is about
            role = ("Several software roles" if re.search(SOFT + r"|engineer|developer", text(p["text"]), re.I) else "Several roles")
        rest = [x for x in parts[1:] if x != role]
        out.append(dict(company=re.sub(r"\s*\(?https?://\S+|\s*\(\s*\)", "", parts[0])[:60], title=role[:140],
                        loc=" / ".join(rest)[:140], remote="remote" in head.lower(), posted=iso(p["time"]),
                        url=f"https://news.ycombinator.com/item?id={p['id']}", desc=text(p["text"]), pay=None, type=None))
    return out, s["title"]


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--discover", type=int, default=150)
    a.add_argument("--yc", type=int, default=0, help="0 = enough to read every page once per SWEEP minutes")
    a.add_argument("--minutes", type=float, default=12, help="stop reading YC company pages after this long")
    a = a.parse_args()
    began = time.time()
    n = a.discover
    st = json.load(open(STATE)) if os.path.exists(STATE) else {
        "feeds": json.load(open(SEED)) if os.path.exists(SEED) else {}, "runs": 0}
    idle = (NOW - iso(st["last"])).total_seconds() / 60 if st.get("last") else 240
    a.yc = a.yc or int(min(260, max(40, idle * 1.1 * 1500 / SWEEP)))
    st["last"] = NOW.isoformat()
    comps = {c["slug"]: c for c in get(YC)}
    yc = list(comps)
    for line in open(EXTRA):
        p = [x.strip() for x in line.split("|")]
        if len(p) == 3 and not line.startswith("#"):
            comps.setdefault("x-" + p[2], dict(slug=p[2], name=p[0], website="https://" + p[1], id=0, team_size=10**6,
                                               batch=None, one_liner=None, url=None))
    errors, found = [], {}
    # larger teams first: they are the ones likely to run a public job feed
    todo = sorted(((s, c) for s, c in comps.items() if s not in st["feeds"]), key=lambda x: -(x[1].get("team_size") or 0))[:n]
    known = [(s, f) for s, f in st["feeds"].items() if f and s in comps]
    with cf.ThreadPoolExecutor(24) as ex:
        for (key, c), (feed, jobs) in zip(todo, ex.map(lambda x: discover(x[1]), todo)):
            if feed == "error":
                errors.append(key)
                continue
            st["feeds"][key] = feed
            if jobs:
                found[key] = (feed, jobs)

        def refresh(x):
            try:
                return x[0], x[1], FEEDS[x[1][0]](x[1][1])
            except Exception as e:
                return x[0], x[1], e
        for s, f, jobs in ex.map(refresh, known):
            if isinstance(jobs, Exception):
                errors.append(s)
            elif jobs:
                found[s] = (f, jobs)
    wide, pool = st.setdefault("wide", {}), cf.ThreadPoolExecutor(1)
    sweep = pool.submit(boards_update, wide, idle, errors, began + a.minutes * 60)
    store = st.setdefault("yc", {})
    if os.path.exists(YC_SEED):
        for s, v in json.load(open(YC_SEED)).items():
            if v["at"] > store.get(s, {}).get("at", ""):
                store[s] = v
    for s in [s for s in store if s not in comps]:
        del store[s]
    due = sorted(yc, key=lambda s: (store.get(s, {}).get("at", ""), -comps[s]["id"]))[:a.yc]
    for i in range(0, max(len(due), 1), 40):
        if i and time.time() - began > a.minutes * 60:
            break
        before = len(errors)
        yc_update(store, due[i:i + 40], errors, began + a.minutes * 60, lists=i == 0)
        if sum(e.startswith("yc:") for e in errors[before:]) >= 3:  # being refused: leave the rest for the next run
            break
    print(f"yc: {sum(v['at'] >= NOW.isoformat(timespec='minutes') for v in store.values())} of {len(due)} due pages read in {time.time() - began:.0f}s")
    created = {norm(j["company"], j["title"]): j["posted"] for c in store.values() for j in c["jobs"].values()}
    names = sweep.result()
    print(f'collected in {time.time() - began:.0f}s')
    rows, more, cut = [], [], NOW - timedelta(days=MAX_AGE)

    def add(j, company, source, extra):
        if not j["url"] or j["posted"] < cut:
            return
        k = j.get("k") or classify(j, every=True)
        row = dict(id=hashlib.sha1(j["url"].encode()).hexdigest()[:16], company=company, title=j["title"], loc=j["loc"][:160],
                         posted=j["posted"].isoformat(timespec="minutes"), url=j["url"], pay=j["pay"], source=source, **k, **extra)
        row = {x: v for x, v in row.items() if v is not None}
        (rows if row.pop("tech") else more).append(row)
    for s, (f, jobs) in found.items():
        c = comps[s]
        for j in jobs:
            old = created.get(norm(c["name"], j["title"]))
            old = old if old and iso(old) < j["posted"] - timedelta(days=7) else None
            add(j, c["name"], f[0].capitalize(), dict(batch=c["batch"], size=c.get("team_size") if c["id"] else None, about=c.get("one_liner"), reposted=old))
    have = {norm(r["company"], r["title"]) for r in rows + more}
    for s, v in store.items():
        c = comps.get(s)
        for j in v["jobs"].values():
            if c and norm(c["name"], j["title"]) not in have:
                add(dict(j, desc=j.get("desc") or "", posted=iso(j["posted"])), c["name"], "YC jobs",
                    dict(batch=c["batch"], size=c.get("team_size"), about=c.get("one_liner")))
    thread = None
    try:
        posts, thread = hn()
        for j in posts:
            add(j, j["company"], "Hacker News", {})
    except Exception as e:
        errors.append("hackernews: " + str(e))
    box = linkedin(st, errors)
    counts = {norm(j["company"], j["title"]): j for j in box["jobs"] if j["applicants"] is not None}
    have, taken = {norm(r["company"], r["title"]) for r in rows + more}, {tuple(f) for f in st["feeds"].values() if f}
    for key, v in wide.items():
        ats, slug = key.split(":", 1)
        for j in v["jobs"] if (ats, slug) not in taken else []:
            if not j["region"] and norm(names[key], j["title"]) not in have:
                add(dict(j, desc="", posted=iso(j["posted"])), names[key], ats.capitalize(), {})
    have = {norm(r["company"], r["title"]) for r in rows + more}
    for j in box["jobs"]:
        if norm(j["company"], j["title"]) not in have:
            add(dict(j, desc=j.get("desc") or "", posted=iso(j["posted"]), pay=None, type=None), j["company"], "LinkedIn", dict(kind=j.get("kind") or "other"))
    for r in rows + more:  # also fills in jobs found elsewhere that are on LinkedIn under the same company and title
        j = counts.get(norm(r["company"], r["title"]))
        if j:
            r.update({k: v for k, v in dict(applicants=j["applicants"], was=j.get("was"), linkedin=j["url"] if j["url"] != r["url"] else None, apply=j.get("apply")).items() if v is not None})
    for l in (rows, more):
        l[:] = sorted({r["id"]: r for r in l}.values(), key=lambda r: r["posted"], reverse=True)
    st.pop("seen", None)
    oldest = lambda d, n: min((v["at"] for v in d.values()), default=None) if len(d) >= n * 0.98 else None
    full = lambda name: sum(r["source"] == name for r in rows + more)
    st["runs"] += 1
    meta = dict(updated=NOW.isoformat(timespec="minutes"), companiesChecked=len(st["feeds"]), companiesHiring=len(yc), others=sum(1 for s, f in st["feeds"].items() if f and s.startswith("x-")),
                feeds=sum(1 for f in st["feeds"].values() if f), ycRead=sum(1 for v in store.values() if v["at"]), hnThread=thread, linkedin=box["at"], all=len(rows) + len(more), ycOldest=oldest({s: v for s, v in store.items() if v["at"]}, len(yc)),
                boards=len(names), boardsRead=len(wide), boardsOldest=oldest(wide, len(names)), perSource={n: full(n) for n in ("LinkedIn", "YC jobs", "Ashby", "Greenhouse", "Lever", "Hacker News")}, errors=len(errors), ycErrors=sum(e.startswith("yc:") for e in errors))
    if not rows:
        raise SystemExit("no jobs collected, keeping the previous jobs.json: %s" % errors[:5])
    # what the page needs to check company feeds itself while it is open
    live = dict(rules=dict(CORE=CORE, SOFT=SOFT, JUNIOR=JUNIOR, SENIOR=SENIOR, FIRSTJOB=FIRSTJOB, YEARS1=YEARS[0], YEARS2=YEARS[1], NOT_ENG=NOT_ENG, INDIA=INDIA, ELSEWHERE=ELSEWHERE),
                feeds=[dict(ats=f[0], slug=f[1], company=comps[s]["name"], batch=comps[s]["batch"],
                            size=comps[s].get("team_size") if comps[s]["id"] else None, about=comps[s].get("one_liner"))
                       for s, f in st["feeds"].items() if f and s in comps])
    for path, data in ((LIVE, live), (OUT, dict(meta=meta, jobs=rows)), (MORE, dict(meta=meta, jobs=more)), (STATE, st)):
        with open(path + ".tmp", "w") as fh:
            json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
        os.replace(path + ".tmp", path)
    li = [r for r in rows if r["source"] == "LinkedIn"]
    known = [r["applicants"] for r in rows if r.get("applicants") is not None]
    print(f"linkedin: {len(box['jobs'])} listed, {len(li)} on the board, {len(known)} board jobs with a count, "
          f"{sum(n <= 25 for n in known)} at 25 or fewer, {sum(r.get('was') is not None for r in rows)} changed;",
          [(r["title"][:40], r["company"], r["loc"], r["level"], r["posted"][:10], r.get("applicants")) for r in li[:6]])
    print(f"linkedin: years known for {sum(r.get('years') is not None for r in li)} of {len(li)}, senior {sum(r['level'] == 'Senior' for r in li)}")
    print(json.dumps(meta), len(rows), "jobs,", len(more), "other roles;", errors[:8])


if __name__ == "__main__":
    main()
