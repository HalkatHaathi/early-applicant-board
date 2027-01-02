"""Fills a job application in a Chrome window for the person to check. It never presses a submit button.

Chrome runs with its own profile folder and is driven over a private pipe, so no debugging port is open.
"""
import fcntl, json, os, subprocess, sys, threading, time

# Finds the fields a person can see on the page, and tags each one so that it can be filled later.
FIND = r"""(() => {
  const docs = [document]; for (const f of document.querySelectorAll('iframe')) { try { if (f.contentDocument) docs.push(f.contentDocument) } catch {} }
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const seen = e => { const r = e.getBoundingClientRect(), s = e.ownerDocument.defaultView.getComputedStyle(e); const w = e.ownerDocument.defaultView; return r.width > 1 && r.height > 1 && r.right + w.scrollX > 0 && r.bottom + w.scrollY > 0 && (+s.opacity > 0 || /radio|checkbox/.test(e.type) || e.getAttribute('role') === 'combobox') && s.visibility !== 'hidden' && s.display !== 'none' };
  const shown = e => seen(e) || [...(e.labels || [])].some(seen) || (e.parentElement && seen(e.parentElement) && /radio|checkbox/.test(e.type));
  let n = window.__eabN || 0; const out = [], used = new Set();
  const tag = e => { if (!e.dataset.eab) e.dataset.eab = String(++n); return e.dataset.eab };
  const byIds = (e, a) => clean((e.getAttribute(a) || '').split(/\s+/).map(i => e.ownerDocument.getElementById(i)?.textContent || '').join(' '));
  const around = e => { let p = e.parentElement; for (let i = 0; p && i < 6; i++, p = p.parentElement) { const l = p.querySelector('legend, label, [class*="label" i], [class*="question" i], h3, h4'); if (l && !l.contains(e) && clean(l.textContent)) return seenText(l) } return '' };
  const seenText = l => clean(l.innerText) || clean(l.textContent);
  const own = e => byIds(e, 'aria-labelledby') || clean([...(e.labels || [])].map(seenText).join(' ')) || clean(e.getAttribute('aria-label'));
  const label = e => (own(e) || around(e) || clean(e.placeholder) || clean(e.name) || clean(e.id)).slice(0, 400);
  const group = (e, items) => { const f = e.closest('fieldset, [role=radiogroup], [role=group]'); const t = f && (clean(f.querySelector('legend')?.textContent) || own(f)); if (t) return t.slice(0, 400);
    let p = e.parentElement; while (p && !items.every(i => p.contains(i))) p = p.parentElement;
    for (let i = 0; p && i < 4; i++, p = p.parentElement) { const l = [...p.querySelectorAll('legend, label, [class*="label" i], [class*="question" i], h3, h4, p')].find(x => !items.some(i => x.contains(i) || [...(i.labels || [])].includes(x)) && clean(x.textContent)); if (l) return clean(l.textContent).slice(0, 400) } return clean(e.name) };
  // a red star is often drawn by the style sheet only
  const star = e => { let p = e.parentElement; for (let i = 0; p && i < 6; i++, p = p.parentElement) { const ls = [...p.querySelectorAll('label, legend, [class*="label" i], [class*="question" i]')].filter(l => !l.contains(e) && !/radio|checkbox/.test(l.control?.type) && clean(l.textContent)); const l = [...(e.labels || [])].find(x => p.contains(x) && !/radio|checkbox/.test(e.type)) || ls[0]; if (l) return /(^|[\s_-])required/i.test(l.className) || ['::after', '::before'].some(x => /[*✱]/.test(getComputedStyle(l, x).content)) } return false };
  const must = (e, l) => star(e) || e.required || e.getAttribute('aria-required') === 'true' || /\*\s*$|\(required\)/i.test(l);
  for (const d of docs) {
    for (const e of d.querySelectorAll('input, textarea, select, [role=combobox], [contenteditable=true]')) {
      if (used.has(e) || e.disabled || e.readOnly && e.getAttribute('role') !== 'combobox') continue;
      const type = (e.type || '').toLowerCase();
      if (/^(hidden|submit|button|image|reset|password|search)$/.test(type) || /captcha/i.test(e.name + e.id)) continue;
      if (type === 'file') { const l = label(e) + ' ' + around(e); out.push({ n: tag(e), kind: 'file', label: clean(l).slice(0, 300), name: (e.name + ' ' + e.id).toLowerCase(), value: e.files.length ? e.files[0].name : '', required: must(e, l) }); continue }
      if (!shown(e) || e.getAttribute('aria-hidden') === 'true' || e.tabIndex < 0 && !/radio|checkbox/.test(type)) continue;
      if (type === 'radio' || type === 'checkbox') {
        const all = e.name ? [...d.querySelectorAll(`input[type=${type}]`)].filter(x => x.name === e.name && x.form === e.form && shown(x)) : [e];
        const items = all.length > 1 ? all : type === 'checkbox' ? [...(e.closest('fieldset, [role=group]')?.querySelectorAll('input[type=checkbox]') || [e])].filter(shown) : [e];
        items.forEach(x => used.add(x)); const opts = items.map(x => own(x) || clean(x.parentElement.textContent) || x.value), l = items.length > 1 ? group(e, items) : clean([opts[0].length < 25 ? group(e, items) : '', opts[0]].filter((x, i, a) => x && a.indexOf(x) === i).join(': '));
        items.forEach(x => { x.dataset.eabGroup = tag(items[0]) });
        out.push({ n: tag(items[0]), kind: type === 'radio' ? 'radio' : items.length > 1 ? 'checks' : 'check', label: l, options: opts, value: items.filter(x => x.checked).map((x, i) => opts[items.indexOf(x)]).join(', '), required: must(e, l) }); continue }
      const l = label(e), combo = e.getAttribute('role') === 'combobox' || e.getAttribute('aria-autocomplete') === 'list';
      if (e.tagName === 'SELECT') out.push({ n: tag(e), kind: 'select', label: l, options: [...e.options].map(o => clean(o.textContent)).filter(Boolean).slice(0, 300), value: e.value ? clean(e.selectedOptions[0]?.textContent) : '', required: must(e, l) });
      else if (combo) { const box = e.closest('[class*="control" i]') || e.parentElement; const v = clean(e.value) || clean(box?.querySelector('[class*="single-value" i], [class*="multi-value" i]')?.textContent); out.push({ n: tag(e), kind: 'combo', label: l, value: v, required: must(e, l) }) }
      else out.push({ n: tag(e), kind: e.tagName === 'TEXTAREA' || e.isContentEditable ? 'long' : 'text', type, label: l, hint: clean(e.placeholder), value: clean(e.value ?? e.textContent), required: must(e, l), max: e.maxLength > 0 ? e.maxLength : null });
    }
    for (const y of d.querySelectorAll('button')) {
      if (clean(y.textContent) !== 'Yes' || !seen(y)) continue;
      const no = [...y.parentElement.querySelectorAll('button')].find(b => clean(b.textContent) === 'No'); if (!no) continue;
      const on = [y, no].find(b => b.getAttribute('aria-pressed') === 'true' || /active|selected/i.test(b.className)); const l = group(y, [y, no]);
      for (const c of y.parentElement.querySelectorAll('input')) { const i = out.findIndex(o => o.n === c.dataset.eab); if (i >= 0) out.splice(i, 1) }
      out.push({ n: tag(y), kind: 'yesno', label: l, options: ['Yes', 'No'], value: on ? clean(on.textContent) : '', required: must(y, l) });
    }
  }
  window.__eabN = n;
  return JSON.stringify({ url: location.href, title: document.title, fields: out, text: clean(document.body?.innerText).slice(0, 600) });
})()"""

GET = r"""const at = n => { for (const d of [document, ...[...document.querySelectorAll('iframe')].map(f => { try { return f.contentDocument } catch { return null } }).filter(Boolean)]) { const e = d.querySelector(`[data-eab="${n}"]`); if (e) return e } return null };
const clean = s => (s || '').replace(/\s+/g, ' ').trim(), low = s => clean(s).toLowerCase();
const best = (list, v, text) => list.find(o => low(text(o)) === low(v)) || list.find(o => low(text(o)).startsWith(low(v))) || (low(v).length > 3 ? list.find(o => low(text(o)).includes(low(v))) : null);
const own = e => clean((e.getAttribute('aria-labelledby') || '').split(/\s+/).map(i => e.ownerDocument.getElementById(i)?.textContent || '').join(' ')) || clean([...(e.labels || [])].map(l => l.textContent).join(' ')) || clean(e.getAttribute('aria-label')) || clean(e.parentElement.textContent) || e.value;
const press = e => { for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) e.dispatchEvent(new (t[0] === 'p' ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, button: 0 })) };
const options = e => { const id = e.getAttribute('aria-controls') || e.getAttribute('aria-owns'), box = id && e.ownerDocument.getElementById(id); return [...(box || e.ownerDocument).querySelectorAll('[role=option]')].filter(o => o.getBoundingClientRect().height > 0) };
"""
PUT = GET + r"""
const e = at(N); if (!e) return 'gone'; e.scrollIntoView({ block: 'center' });
if (KIND === 'select') { const o = best([...e.options], V[0], o => o.textContent); if (!o) return 'no option'; Object.getOwnPropertyDescriptor(e.ownerDocument.defaultView.HTMLSelectElement.prototype, 'value').set.call(e, o.value); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 'ok' }
if (KIND === 'radio' || KIND === 'checks') { const all = [...e.ownerDocument.querySelectorAll(`[data-eab-group="${N}"]`)]; let hit = 0; for (const v of KIND === 'radio' ? V.slice(0, 1) : V) { const o = best(all, v, own); if (o) { if (!o.checked) o.click(); hit++ } } return hit ? 'ok' : 'no option' }
if (KIND === 'yesno') { const b = [...e.parentElement.querySelectorAll('button')].find(b => low(b.textContent) === low(V[0])); if (!b) return 'no option'; b.click(); return 'ok' }
e.focus();
if (e.isContentEditable) { e.textContent = V[0]; e.dispatchEvent(new InputEvent('input', { bubbles: true })); return 'ok' }
const P = e.tagName === 'TEXTAREA' ? 'HTMLTextAreaElement' : 'HTMLInputElement';
Object.getOwnPropertyDescriptor(e.ownerDocument.defaultView[P].prototype, 'value').set.call(e, V[0]);
e.dispatchEvent(new InputEvent('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); return e.value ? 'ok' : 'refused';"""


class Gone(Exception):
    pass


class Chrome:
    """A visible Chrome window, driven over a pipe."""

    def __init__(self, exe, folder):
        folder.mkdir(parents=True, exist_ok=True)
        r1, w1 = os.pipe()
        r2, w2 = os.pipe()
        a, b = fcntl.fcntl(r1, fcntl.F_DUPFD, 20), fcntl.fcntl(w2, fcntl.F_DUPFD, 20)
        os.close(r1), os.close(w2)
        args = [exe, "--remote-debugging-pipe", f"--user-data-dir={folder}", "--no-first-run", "--no-default-browser-check", "--window-size=1200,950"]
        if os.environ.get("BOARD_HEADLESS"):
            args += ["--headless=new", "--no-sandbox"]
        self.p = subprocess.Popen(["/bin/bash", "-c", f'exec "$@" 3<&{a} 4>&{b}', "bash", *args, "about:blank"], pass_fds=(a, b), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        os.close(a), os.close(b)
        self.w, self.r = w1, r2
        self.n, self.wait, self.lock, self.alive, self.frames = 0, {}, threading.Lock(), True, {}
        threading.Thread(target=self.listen, daemon=True).start()
        self.call("Target.setDiscoverTargets", discover=True)

    def listen(self):
        buf = b""
        while True:
            try:
                got = os.read(self.r, 1 << 16)
            except OSError:
                got = b""
            if not got:
                break
            buf += got
            *parts, buf = buf.split(b"\0")
            for m in map(json.loads, parts):
                if "id" in m:
                    w = self.wait.pop(m["id"], None)
                    if w:
                        w[1] = m
                        w[0].set()
                elif m["method"] == "Target.attachedToTarget":
                    self.frames.setdefault(m.get("sessionId"), set()).add(m["params"]["sessionId"])
                elif m["method"] == "Target.detachedFromTarget":
                    for s in self.frames.values():
                        s.discard(m["params"]["sessionId"])
        self.alive = False
        for w in list(self.wait.values()):
            w[0].set()

    def call(self, method, session=None, timeout=30, **params):
        if not self.alive:
            raise Gone()
        w = [threading.Event(), None]
        with self.lock:
            self.n += 1
            i = self.n
            self.wait[i] = w
            m = {"id": i, "method": method, "params": params}
            if session:
                m["sessionId"] = session
            data = json.dumps(m).encode() + b"\0"
            try:
                while data:
                    data = data[os.write(self.w, data):]
            except OSError:
                raise Gone()
        if not w[0].wait(timeout):
            raise TimeoutError(method)
        if w[1] is None:
            raise Gone()
        if "error" in w[1]:
            raise RuntimeError(w[1]["error"].get("message"))
        return w[1]["result"]

    def pages(self):
        return [t for t in self.call("Target.getTargets")["targetInfos"] if t["type"] == "page"]

    def open(self, url):
        t = self.call("Target.createTarget", url=url)["targetId"]
        for p in self.pages():
            if p["url"] == "about:blank" and p["targetId"] != t:
                self.call("Target.closeTarget", targetId=p["targetId"])
        return t

    def latest(self, target):
        """The tab for this application, or the tab that it opened."""
        pages = self.pages()
        for _ in range(5):
            kid = next((p["targetId"] for p in pages if p.get("openerId") == target), None)
            if not kid:
                break
            target = kid
        return target if any(p["targetId"] == target for p in pages) else None

    def attach(self, target):
        s = self.call("Target.attachToTarget", targetId=target, flatten=True)["sessionId"]
        self.call("Target.setAutoAttach", s, autoAttach=True, waitForDebuggerOnStart=False, flatten=True)
        self.call("Page.bringToFront", s)
        return s

    def js(self, session, body, timeout=30):
        r = self.call("Runtime.evaluate", session, timeout, expression=body, returnByValue=True, awaitPromise=True)
        if r.get("exceptionDetails"):
            raise RuntimeError(str(r["exceptionDetails"].get("exception", {}).get("description"))[:300])
        return r["result"].get("value")


def run(body, **names):
    return "(() => {" + "".join(f"const {k} = {json.dumps(v)};" for k, v in names.items()) + body + "})()"


class Form:
    """The fields of the page that is open now, over the page and the frames in it."""

    def __init__(self, chrome, target):
        self.c, self.s = chrome, chrome.attach(target)
        self.where, self.fields, self.url, self.text = {}, [], "", ""

    def sessions(self):
        return [self.s, *self.c.frames.get(self.s, ())]

    def find(self, patience=15):
        last, end = -1, time.time() + patience
        while True:
            self.fields, self.where = [], {}
            for k, s in enumerate(self.sessions()):
                try:
                    got = json.loads(self.c.js(s, FIND))
                except (RuntimeError, TimeoutError, TypeError, ValueError):
                    continue  # the page is still changing, or the frame has gone
                if k == 0:
                    self.url, self.text = got["url"], got["text"]
                for f in got["fields"]:
                    f["id"] = f"{k}.{f.pop('n')}"
                    self.where[f["id"]] = s
                    self.fields.append(f)
            n = len(self.fields)
            if n >= 3 and n == last or time.time() > end:
                return self.fields
            last = n
            time.sleep(1)

    def shows(self, name):
        for s in self.sessions():
            try:
                if self.c.js(s, run("const d = [document, ...[...document.querySelectorAll('iframe')].map(f => { try { return f.contentDocument } catch { return null } }).filter(Boolean)]; return d.some(x => x.body?.innerText.includes(F) || [...x.querySelectorAll('input[type=file]')].some(i => i.files[0]?.name === F))", F=name)):
                    return True
            except (RuntimeError, TimeoutError):
                pass
        return False

    def read_choices(self):
        """Opens each drop-down once to see what it offers."""
        for f in self.fields:
            if f["kind"] == "combo" and not f["value"]:
                s, n = self.where[f["id"]], f["id"].split(".")[1]
                try:
                    self.c.js(s, run(GET + "const e = at(N); if (!e) return; e.scrollIntoView({block:'center'}); e.focus(); press(e);", N=n))
                    time.sleep(0.35)
                    f["options"] = self.c.js(s, run(GET + "const e = at(N); return e ? options(e).map(o => clean(o.textContent)).slice(0, 80) : []", N=n)) or []
                    self.key(s, "Escape")
                    self.c.js(s, run(GET + "at(N)?.blur()", N=n))
                except (RuntimeError, TimeoutError):
                    f["options"] = []

    def key(self, s, k):
        for t in ("keyDown", "keyUp"):
            self.c.call("Input.dispatchKeyEvent", self.s, type=t, key=k, code=k, windowsVirtualKeyCode={"Escape": 27}[k])

    def put(self, f, values):
        s, n = self.where[f["id"]], f["id"].split(".")[1]
        if f["kind"] != "combo":
            return self.c.js(s, run(PUT, N=n, KIND=f["kind"], V=values))
        pick = GET + "const e = at(N), o = e && best(options(e), V, o => o.textContent); if (!o) return false; o.scrollIntoView({block:'nearest'}); press(o); return true"
        for v in values:
            self.c.js(s, run(GET + "const e = at(N); e.scrollIntoView({block:'center'}); e.focus(); press(e);", N=n))
            time.sleep(0.3)
            ok = self.c.js(s, run(pick, N=n, V=v))
            if not ok:  # lists that only appear while typing, such as a city search
                self.c.call("Input.insertText", self.s, text=v.split(",")[0])
                for _ in range(6):
                    time.sleep(0.5)
                    ok = self.c.js(s, run(pick, N=n, V=v)) or self.c.js(s, run(pick, N=n, V=v.split(",")[0]))
                    if ok:
                        break
            if not ok:
                self.c.js(s, run(GET + "const e = at(N); if (e.tagName === 'INPUT') { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ''); e.dispatchEvent(new InputEvent('input', {bubbles: true})) } e.blur()", N=n))
                return "no option"
            time.sleep(0.2)
        return "ok"

    def attach_file(self, f, path):
        s, n = self.where[f["id"]], f["id"].split(".")[1]
        o = self.c.call("Runtime.evaluate", s, expression=run(GET + "return at(N)", N=n))["result"]
        self.c.call("DOM.setFileInputFiles", s, files=[str(path)], objectId=o["objectId"])
        return "ok"
