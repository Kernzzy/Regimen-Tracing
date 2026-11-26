(() => {
  'use strict';

  const R = window.REGIMEN;
  const KEYS = { log: 'ironlog.log.v1', dirty: 'ironlog.dirty.v1', cfg: 'ironlog.cfg.v1' };
  const $ = (s, el = document) => el.querySelector(s);
  const unit = R.weightUnit || 'kg';

  /* ================================================================ utils */
  const pad = (n) => String(n).padStart(2, '0');
  const dateStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; };
  const shiftStr = (s, n) => dateStr(addDays(parseDate(s), n));
  const mondayOf = (s) => { const d = parseDate(s); return dateStr(addDays(d, -((d.getDay() + 6) % 7))); };
  const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 864e5);
  const fmtDate = (s, long = false) =>
    parseDate(s).toLocaleDateString('en-IN', long
      ? { weekday: 'long', day: 'numeric', month: 'long' }
      : { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtShort = (s) => parseDate(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
  const fmtNum = (n) => (n == null ? '' : String(n));
  const r1 = (n) => Math.round(n * 10) / 10;
  const ago = (n) => shiftStr(state.today, -n);

  function lsGet(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function lsSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* storage full or blocked */ } }

  function b64enc(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64dec(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  /* ========================================================== regimen data */
  const dayById = (id) => R.days.find((d) => d.id === id);
  const cycleDays = () => R.days.filter((d) => d.number);
  const exByName = {};
  R.days.forEach((d) => d.exercises.forEach((e) => { if (!exByName[e.name]) exByName[e.name] = e; }));
  const REST_COLOR = '#8a95a3';
  const typeColor = (t) => (t === 'rest' ? REST_COLOR : (dayById(t) ? dayById(t).color : REST_COLOR));
  const typeName = (t) => (t === 'rest' ? 'Rest day' : (dayById(t) ? dayById(t).name : t));

  /* ================================================================ config */
  function detectRepo() {
    const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    if (!m) return { owner: '', repo: '' };
    const seg = location.pathname.split('/').filter(Boolean)[0];
    return { owner: m[1], repo: seg && !/\.html?$/i.test(seg) ? seg : `${m[1]}.github.io` };
  }
  const detected = detectRepo();
  const cfg = Object.assign({ owner: '', repo: '', branch: '', path: 'data/log.json', token: '', theme: 'dark' }, lsGet(KEYS.cfg, {}));
  if (!cfg.owner) cfg.owner = detected.owner;
  if (!cfg.repo) cfg.repo = detected.repo;
  if (!cfg.path) cfg.path = 'data/log.json';
  const hasToken = () => !!(cfg.token && cfg.owner && cfg.repo);
  function applyTheme() {
    if (cfg.theme === 'light' || cfg.theme === 'dark') document.documentElement.dataset.theme = cfg.theme;
    else delete document.documentElement.dataset.theme;
  }
  applyTheme();

  /* ============================================================ habit colours */
  const HUES = ['#10b981', '#6366f1', '#f59e0b', '#ec4899', '#0ea5e9', '#8b5cf6', '#f97316', '#84cc16'];
  function assignColors(defs) {
    const used = new Set(defs.filter((d) => d.color).map((d) => d.color));
    defs.forEach((d, i) => {
      if (d.color) return;
      const free = HUES.find((h) => !used.has(h));
      d.color = free || HUES[i % HUES.length];
      used.add(d.color);
    });
    return defs;
  }

  /* ================================================================= state */
  function normSession(s) { if (s && !s.exercises) s.exercises = {}; return s; }
  function normLog(l) {
    const o = l && typeof l === 'object' ? l : {};
    o.sessions = o.sessions && typeof o.sessions === 'object' ? o.sessions : {};
    Object.values(o.sessions).forEach(normSession);
    o.habitDays = o.habitDays && typeof o.habitDays === 'object' ? o.habitDays : {};
    o.habitDefs = assignColors(Array.isArray(o.habitDefs) ? o.habitDefs : JSON.parse(JSON.stringify(R.habits || [])));
    o.custom = Array.isArray(o.custom) ? o.custom : [];
    return o;
  }

  const state = {
    log: normLog(lsGet(KEYS.log, {})),
    dirty: lsGet(KEYS.dirty, {}),      // key -> revision counter. key = "YYYY-MM-DD" (session), "h:YYYY-MM-DD" (habits), "meta" (habit list + custom exercises)
    sha: null,
    today: dateStr(),
    date: dateStr(),                   // day shown on the Today tab
    hdate: dateStr(),                  // day shown on the Habits tab
    tab: 'home',
    homeSel: null,
    homeW: 0,
    fresh: true,
    changing: false,
    ready: false,
    sync: 'idle',
    syncMsg: '',
    filter: '',
    prog: { exercise: '', metric: 'top', habit: '' },
  };

  const sessions = () => state.log.sessions;
  const hasWork = (s) => !!(s && s.type !== 'rest' && s.exercises && Object.keys(s.exercises).length > 0);
  const gymDates = () => Object.keys(sessions()).filter((d) => hasWork(sessions()[d])).sort();

  function persist() { lsSet(KEYS.log, state.log); lsSet(KEYS.dirty, state.dirty); }

  /* ============================================================ serialising */
  function cleanSession(s) {
    const out = { type: s.type, exercises: {} };
    Object.entries(s.exercises || {}).forEach(([name, ex]) => {
      const sets = (ex.sets || [])
        .filter((x) => x && (x.w != null || x.r != null))
        .map((x) => { const o = {}; if (x.w != null) o.w = x.w; if (x.r != null) o.r = x.r; return o; });
      out.exercises[name] = { sets };
    });
    if (s.note && s.note.trim()) out.note = s.note.trim();
    return out;
  }
  function serialize(log) {
    const sess = Object.keys(log.sessions).sort().map((d) => `${JSON.stringify(d)}:${JSON.stringify(cleanSession(log.sessions[d]))}`);
    const hab = Object.keys(log.habitDays).sort().filter((d) => Object.keys(log.habitDays[d]).length).map((d) => `${JSON.stringify(d)}:${JSON.stringify(log.habitDays[d])}`);
    return `{"version":2,"unit":${JSON.stringify(unit)},"custom":${JSON.stringify(log.custom)},"habitDefs":${JSON.stringify(log.habitDefs)},` +
      `"sessions":{\n${sess.join(',\n')}\n},"habitDays":{\n${hab.join(',\n')}\n}}\n`;
  }

  /* ============================================================ GitHub sync */
  class GhError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

  const repoUrl = () => `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
  const contentsUrl = (withRef) =>
    `${repoUrl()}/contents/${cfg.path.split('/').map(encodeURIComponent).join('/')}` +
    (withRef && cfg.branch ? `?ref=${encodeURIComponent(cfg.branch)}` : '');
  const ghHeaders = () => ({
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${cfg.token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  });

  async function ghFetch(url, opts) {
    try { return await fetch(url, opts); } catch (e) { throw new GhError('Offline', 0); }
  }

  async function ghRead() {
    const res = await ghFetch(contentsUrl(true), { headers: ghHeaders(), cache: 'no-store' });
    if (res.status === 404) return { sha: null, data: null };
    if (res.status === 401) throw new GhError('Token rejected. Check it in Settings.', 401);
    if (res.status === 403) throw new GhError('GitHub refused the request (rate limit or token permissions).', 403);
    if (!res.ok) throw new GhError(`GitHub error ${res.status}`, res.status);
    const j = await res.json();
    let data;
    try { data = JSON.parse(b64dec(j.content)); } catch (e) { throw new GhError('The log file on GitHub is not valid JSON.', 1); }
    return { sha: j.sha, data };
  }

  async function ghWrite(content, message) {
    const body = { message, content: b64enc(content) };
    if (state.sha) body.sha = state.sha;
    if (cfg.branch) body.branch = cfg.branch;
    const res = await ghFetch(contentsUrl(false), {
      method: 'PUT',
      headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders()),
      body: JSON.stringify(body),
    });
    if (res.status === 200 || res.status === 201) { const j = await res.json(); return { ok: true, sha: j.content.sha }; }
    if (res.status === 409 || res.status === 422) return { ok: false, conflict: true };
    if (res.status === 401) throw new GhError('Token rejected. Check it in Settings.', 401);
    if (res.status === 403) throw new GhError('Token cannot write. It needs Contents: Read and write.', 403);
    if (res.status === 404) throw new GhError('Repo or file path not found. Check Settings and the token\'s repo access.', 404);
    throw new GhError(`GitHub error ${res.status}`, res.status);
  }

  // Remote wins for everything that has no unsynced local edits.
  function mergeRemote(remote) {
    const r = remote || {};
    const rs = r.sessions || {};
    Object.keys(rs).forEach((d) => { if (!(d in state.dirty)) state.log.sessions[d] = normSession(rs[d]); });
    Object.keys(state.log.sessions).forEach((d) => { if (!(d in state.dirty) && !(d in rs)) delete state.log.sessions[d]; });
    const rh = r.habitDays || {};
    Object.keys(rh).forEach((d) => { if (!(`h:${d}` in state.dirty)) state.log.habitDays[d] = rh[d]; });
    Object.keys(state.log.habitDays).forEach((d) => { if (!(`h:${d}` in state.dirty) && !(d in rh)) delete state.log.habitDays[d]; });
    if (!('meta' in state.dirty)) {
      if (Array.isArray(r.habitDefs)) state.log.habitDefs = assignColors(r.habitDefs);
      if (Array.isArray(r.custom)) state.log.custom = r.custom;
    }
  }

  async function pull() {
    if (hasToken()) {
      const { sha, data } = await ghRead();
      state.sha = sha;
      if (data) mergeRemote(data);
    } else {
      let res;
      try { res = await fetch(`data/log.json?t=${Date.now()}`, { cache: 'no-store' }); } catch (e) { return; }
      if (res.ok) { try { mergeRemote(await res.json()); } catch (e) { /* not json */ } }
    }
    persist();
  }

  function commitMessage(keys) {
    const dates = keys.filter((k) => /^\d/.test(k)).sort();
    if (dates.length) {
      const d = dates.pop(); const s = state.log.sessions[d];
      return `Gym log ${d}${s ? ` – ${typeName(s.type)}` : ''}`;
    }
    const h = keys.filter((k) => k.startsWith('h:')).sort();
    if (h.length) return `Habits ${h.pop().slice(2)}`;
    return 'Update habits and exercises';
  }

  async function pushNow() {
    const snap = Object.assign({}, state.dirty);
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await ghWrite(serialize(state.log), commitMessage(Object.keys(snap)));
      if (r.ok) {
        state.sha = r.sha;
        Object.keys(snap).forEach((k) => { if (state.dirty[k] === snap[k]) delete state.dirty[k]; });
        persist();
        return;
      }
      const { sha, data } = await ghRead();   // conflict: take the latest remote, re-apply our edits on top
      state.sha = sha;
      if (data) mergeRemote(data);
    }
    throw new GhError('GitHub kept reporting a conflict. Tap to retry.', 2);
  }

  let timer = null;
  let inflight = false;

  function setSync(s, msg = '') { state.sync = s; state.syncMsg = msg; updateChrome(); }

  function scheduleSave() {
    if (!Object.keys(state.dirty).length) return;
    if (!hasToken()) { setSync('local'); return; }
    setSync('pending');
    clearTimeout(timer);
    timer = setTimeout(flush, 1200);
  }

  async function flush() {
    clearTimeout(timer);
    if (!hasToken() || inflight) return;
    if (!Object.keys(state.dirty).length) { setSync('saved'); return; }
    inflight = true;
    setSync('saving');
    let ok = false;
    try { await pushNow(); ok = true; setSync('saved'); }
    catch (e) { setSync(e.message === 'Offline' ? 'offline' : 'error', e.message); }
    finally {
      inflight = false;
      if (ok && Object.keys(state.dirty).length) scheduleSave();   // edits made while saving
    }
  }

  function touch(key) {
    state.dirty[key] = (state.dirty[key] || 0) + 1;
    persist();
    scheduleSave();
    updateChrome();
  }

  /* ============================================================= exercises */
  function exerciseInfo(name) {
    if (exByName[name]) return exByName[name];
    const c = state.log.custom.find((x) => x.name === name);
    const kind = c ? c.kind : 'weight';
    return { name, sets: 3, targets: ['', '', ''], custom: true, group: 'Added', unit: kind === 'timed' ? 'sec' : undefined, bodyweight: kind === 'bodyweight' };
  }
  const blankSets = (ex) => Array.from({ length: ex.sets }, () => ({ w: null, r: null }));

  function allNames() {
    const set = new Set(Object.keys(exByName));
    state.log.custom.forEach((c) => set.add(c.name));
    Object.values(sessions()).forEach((s) => Object.keys(s.exercises || {}).forEach((n) => set.add(n)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  function setsOn(s, name) {
    const ex = s.exercises && s.exercises[name];
    return ex ? (ex.sets || []).filter((x) => x && (x.w != null || x.r != null)) : [];
  }

  function lastFor(name, beforeDate) {
    const dates = Object.keys(sessions()).filter((d) => d < beforeDate).sort().reverse();
    for (const d of dates) { const sets = setsOn(sessions()[d], name); if (sets.length) return { date: d, sets }; }
    return null;
  }

  function fmtSet(x, ex) {
    if (ex && ex.unit === 'sec') return x.r != null ? `${x.r}s` : '–';
    if (x.w == null) return x.r != null ? `${x.r} reps` : '–';
    return x.r != null ? `${x.w}×${x.r}` : `${x.w}`;
  }
  const fmtSets = (sets, ex) => sets.map((x) => fmtSet(x, ex)).join('  ');

  // 'time' | 'reps' (no weight ever used) | 'weight'
  function exerciseMode(name) {
    if (exerciseInfo(name).unit === 'sec') return 'time';
    for (const s of Object.values(sessions())) if (setsOn(s, name).some((x) => x.w != null && x.w > 0)) return 'weight';
    return 'reps';
  }

  function metricFor(sets, metric, mode) {
    if (!sets.length) return null;
    if (mode === 'time' || mode === 'reps') return Math.max(...sets.map((x) => x.r || 0));
    const w = sets.filter((x) => x.w != null);
    if (!w.length) return null;
    if (metric === '1rm') return r1(Math.max(...w.map((x) => x.w * (1 + (x.r || 1) / 30))));
    if (metric === 'vol') return Math.round(w.reduce((a, x) => a + x.w * (x.r || 0), 0));
    return Math.max(...w.map((x) => x.w));
  }

  function exerciseSeries(name, metric) {
    const mode = exerciseMode(name);
    return Object.keys(sessions()).sort().map((d) => {
      const y = metricFor(setsOn(sessions()[d], name), metric, mode);
      return y == null ? null : { d, y };
    }).filter(Boolean);
  }

  function topSetReps(name, d) {
    const sets = setsOn(sessions()[d], name).filter((x) => x.w != null);
    if (!sets.length) return 0;
    const top = Math.max(...sets.map((x) => x.w));
    return Math.max(...sets.filter((x) => x.w === top).map((x) => x.r || 0));
  }

  function dominantColor(name) {
    const c = {};
    Object.values(sessions()).forEach((s) => { if (s.exercises && s.exercises[name]) c[s.type] = (c[s.type] || 0) + 1; });
    const best = Object.keys(c).sort((a, b) => c[b] - c[a])[0];
    return best && best !== 'rest' ? typeColor(best) : 'var(--ink)';
  }

  function lastTrained(typeId) {
    const ds = gymDates().filter((d) => sessions()[d].type === typeId);
    return ds.length ? ds[ds.length - 1] : null;
  }
  function upNextId() {
    const cyc = cycleDays();
    let best = null;
    cyc.forEach((d) => {
      const lt = lastTrained(d.id);
      const key = lt || '0000-00-00';
      if (!best || key < best.key) best = { id: d.id, key };
    });
    return best ? best.id : cyc[0].id;
  }
  function dayNumber(date) {
    const dates = gymDates();
    const i = dates.indexOf(date);
    return i >= 0 ? i + 1 : dates.length + 1;
  }
  const sinceText = (d) => {
    const n = daysBetween(d, state.today);
    return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
  };

  /* =================================================================== habits */
  const habitDefs = () => state.log.habitDefs;
  const hv = (date, id) => { const d = state.log.habitDays[date]; return d && d[id] != null ? d[id] : null; };
  function setHabit(date, id, val) {
    const days = state.log.habitDays;
    if (val == null) {
      if (days[date]) { delete days[date][id]; if (!Object.keys(days[date]).length) delete days[date]; }
    } else {
      (days[date] = days[date] || {})[id] = val;
    }
    touch(`h:${date}`);
  }
  function habitHit(def, v) {
    if (v == null) return false;
    if (def.kind === 'check') return v > 0;
    if (def.target == null || def.mode === 'track') return true;
    return def.mode === 'atmost' ? v <= def.target : v >= def.target;
  }
  function habitStreak(def) {
    let n = 0;
    let d = state.today;
    if (!habitHit(def, hv(d, def.id))) d = shiftStr(d, -1);
    while (habitHit(def, hv(d, def.id)) && n < 3650) { n++; d = shiftStr(d, -1); }
    return n;
  }
  function firstLogged(def) {
    const ds = Object.keys(state.log.habitDays).filter((d) => state.log.habitDays[d][def.id] != null).sort();
    return ds[0] || null;
  }
  // Missing days count as misses, but the window never starts before the first entry.
  function habitStats(def, n) {
    const first = firstLogged(def);
    if (!first) return null;
    const startWin = ago(n - 1);
    const start = first > startWin ? first : startWin;
    const days = daysBetween(start, state.today) + 1;
    let hits = 0;
    for (let i = 0; i < days; i++) if (habitHit(def, hv(shiftStr(start, i), def.id))) hits++;
    return { hits, days, pct: Math.round((hits / days) * 100) };
  }
  const goalText = (def) => {
    if (def.kind === 'check') return 'Tick when done';
    if (def.target == null) return 'Just tracking';
    if (def.mode === 'atmost') return `Up to ${def.target} ${def.unit}`;
    if (def.mode === 'track') return `Goal ${def.target} ${def.unit}`;
    return `Goal ${def.target} ${def.unit}`;
  };

  /* ================================================================== charts */
  function niceTicks(min, max, n = 4) {
    if (min === max) { const p = Math.max(1, Math.abs(min) * 0.1); min -= p; max += p; }
    const raw = (max - min) / n;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6));
    return { lo, hi: ticks[ticks.length - 1], ticks };
  }
  const axisNum = (v) => (Math.abs(v) >= 10000 ? `${+(v / 1000).toFixed(1)}k` : String(+v.toFixed(2)));

  function lineChart(pts, o = {}) {
    if (!pts.length) return '';
    const W = 520, H = o.h || 220, L = 44, Rt = 16, T = 18, B = 28;
    const ys = pts.map((p) => p.y);
    let lo = Math.min(...ys), hi = Math.max(...ys);
    if (o.goal != null) { lo = Math.min(lo, o.goal); hi = Math.max(hi, o.goal); }
    const nt = niceTicks(lo, hi, 4);
    const t0 = parseDate(pts[0].d).getTime(), t1 = parseDate(pts[pts.length - 1].d).getTime();
    const x = (d) => (pts.length === 1 || t0 === t1 ? L + (W - L - Rt) / 2 : L + ((parseDate(d).getTime() - t0) / (t1 - t0)) * (W - L - Rt));
    const y = (v) => T + (1 - (v - nt.lo) / (nt.hi - nt.lo)) * (H - T - B);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || 'Chart')}" style="--c:${o.color || 'var(--ink)'}">`;
    nt.ticks.forEach((v) => {
      s += `<line class="ch-grid" x1="${L}" x2="${W - Rt}" y1="${y(v)}" y2="${y(v)}"/><text class="ch-ax" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${axisNum(v)}</text>`;
    });
    if (o.goal != null) s += `<line class="ch-goal" x1="${L}" x2="${W - Rt}" y1="${y(o.goal)}" y2="${y(o.goal)}"/><text class="ch-ax" x="${W - Rt}" y="${y(o.goal) - 5}" text-anchor="end">goal ${o.goal}</text>`;
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
    if (pts.length > 1) s += `<path class="ch-area" d="${path} L${x(pts[pts.length - 1].d).toFixed(1)},${H - B} L${x(pts[0].d).toFixed(1)},${H - B} Z"/><path class="ch-line" d="${path}"/>`;
    const bestY = Math.max(...ys);
    pts.forEach((p, i) => {
      const isBest = p.y === bestY && o.markBest !== false;
      s += `<circle class="${isBest ? 'ch-best' : 'ch-dot'}" cx="${x(p.d).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="${isBest ? 5 : 3.5}"><title>${esc(fmtShort(p.d))}: ${p.y}${o.unit ? ' ' + esc(o.unit) : ''}</title></circle>`;
      if (i === pts.length - 1) s += `<text class="ch-val" x="${x(p.d).toFixed(1)}" y="${(y(p.y) - 10).toFixed(1)}" text-anchor="${x(p.d) > W - 44 ? 'end' : 'middle'}">${p.y}</text>`;
    });
    s += `<text class="ch-ax" x="${L}" y="${H - 8}" text-anchor="start">${esc(fmtShort(pts[0].d))}</text>`;
    if (pts.length > 1) s += `<text class="ch-ax" x="${W - Rt}" y="${H - 8}" text-anchor="end">${esc(fmtShort(pts[pts.length - 1].d))}</text>`;
    return s + '</svg>';
  }

  function barChart(items, o = {}) {
    const W = 520, H = o.h || 170, L = 28, Rt = 8, T = 18, B = 26;
    const max = Math.max(1, ...items.map((i) => i.value));
    const nt = niceTicks(0, max, Math.min(4, max));
    const n = items.length, slot = (W - L - Rt) / n, bw = slot * 0.62;
    const y = (v) => T + (1 - v / nt.hi) * (H - T - B);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || 'Chart')}" style="--c:${o.color || 'var(--ink)'}">`;
    nt.ticks.forEach((v) => { s += `<line class="ch-grid" x1="${L}" x2="${W - Rt}" y1="${y(v)}" y2="${y(v)}"/><text class="ch-ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${axisNum(v)}</text>`; });
    items.forEach((it, i) => {
      const cx = L + slot * i + slot / 2;
      const h = (H - B) - y(it.value);
      if (it.value > 0) s += `<rect class="ch-bar" x="${(cx - bw / 2).toFixed(1)}" y="${y(it.value).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="3"${it.color ? ` style="fill:${it.color}"` : ''}><title>${esc(it.label)}: ${it.value}</title></rect><text class="ch-val" x="${cx.toFixed(1)}" y="${(y(it.value) - 5).toFixed(1)}" text-anchor="middle">${it.value}</text>`;
      if (n <= 8 || i % 2 === n % 2 || i === n - 1) s += `<text class="ch-ax" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(it.short || it.label)}</text>`;
    });
    return s + '</svg>';
  }

  const hbars = (rows, o = {}) => `<ul class="hbars">${rows.map((r) =>
    `<li><span class="hb-l">${esc(r.label)}</span><span class="hb-t"><i style="width:${Math.max(0, Math.min(100, r.pct))}%;background:${r.color || 'var(--ink)'}"></i></span><span class="hb-v">${esc(r.value)}</span></li>`).join('')}</ul>`;

  /* ================================================================ insights */
  function insights() {
    const out = [];
    const dates = gymDates();
    if (dates.length) {
      if (dates.length >= 3) {
        const a = dates.filter((d) => d > ago(28)).length;
        const b = dates.filter((d) => d <= ago(28) && d > ago(56)).length;
        let body = `${a} gym days in the last 4 weeks, about ${r1(a / 4)} a week.`;
        if (b > 0) body += a > b ? ` That is ${a - b} more than the 4 weeks before.` : a < b ? ` That is ${b - a} fewer than the 4 weeks before.` : ' Same as the 4 weeks before.';
        out.push({ tone: a >= b ? 'good' : 'info', title: 'Consistency', body });
      }
      const last = dates[dates.length - 1];
      const since = daysBetween(last, state.today);
      if (since >= 4) out.push({ tone: 'warn', title: `${since} days since your last session`, body: `Your last one was ${fmtDate(last)} (${typeName(sessions()[last].type)}).` });

      const lastOf = {};
      dates.forEach((d) => { lastOf[sessions()[d].type] = d; });
      let worst = null;
      cycleDays().forEach((day) => {
        if (!lastOf[day.id]) return;
        const n = daysBetween(lastOf[day.id], state.today);
        if (n >= 8 && (!worst || n > worst.n)) worst = { day, n };
      });
      if (worst) out.push({ tone: 'info', title: `${worst.day.name} is due`, body: `Last trained ${worst.n} days ago (${fmtShort(lastOf[worst.day.id])}).` });

      const prs = [];
      const stuck = [];
      allNames().forEach((n) => {
        if (exerciseMode(n) !== 'weight') return;
        const ser = exerciseSeries(n, 'top');
        if (ser.length >= 2) {
          let best = -Infinity, pr = null;
          ser.forEach((p, i) => { if (i > 0 && p.y > best) pr = p; best = Math.max(best, p.y); });
          if (pr && pr.d > ago(14)) prs.push({ n, p: pr });
        }
        if (ser.length >= 4) {
          let len = 1;
          while (len < ser.length && ser[ser.length - 1 - len].y === ser[ser.length - 1].y) len++;
          if (len >= 4) {
            const first = topSetReps(n, ser[ser.length - len].d), lastR = topSetReps(n, ser[ser.length - 1].d);
            if (lastR <= first) stuck.push({ n, y: ser[ser.length - 1].y, len });
          }
        }
      });
      prs.sort((a, b) => b.p.d.localeCompare(a.p.d));
      if (prs.length) out.push({ tone: 'good', title: 'New personal bests', body: prs.slice(0, 3).map((x) => `${x.n} ${x.p.y} ${unit} (${fmtShort(x.p.d)})`).join(', ') + '.' });
      stuck.sort((a, b) => b.len - a.len);
      stuck.slice(0, 2).forEach((x) => out.push({ tone: 'warn', title: `${x.n} has stalled`, body: `Top set has been ${x.y} ${unit} for ${x.len} sessions with no extra reps. One more rep or the smallest plate jump can break it.` }));

      let tot = 0, extra = 0;
      dates.filter((d) => d > ago(28)).forEach((d) => {
        const s = sessions()[d]; const day = dayById(s.type);
        if (!day || day.custom) return;
        const names = new Set(day.exercises.map((e) => e.name));
        Object.keys(s.exercises).forEach((n) => { tot++; if (!names.has(n)) extra++; });
      });
      if (tot >= 8 && extra / tot >= 0.15) out.push({ tone: 'info', title: 'You mix it up', body: `${Math.round((extra / tot) * 100)}% of the exercises you logged in the last 4 weeks were not on that day's regimen list. They are tracked like any other, so the charts show what you really did.` });
    }

    const bw = habitDefs().find((d) => d.id === 'bodyweight');
    if (bw) {
      const pts = [];
      for (let i = 27; i >= 0; i--) { const v = hv(ago(i), bw.id); if (v != null) pts.push({ d: ago(i), v }); }
      if (pts.length >= 2) {
        const delta = r1(pts[pts.length - 1].v - pts[0].v);
        let body = `${pts[0].v} to ${pts[pts.length - 1].v} ${bw.unit} over ${daysBetween(pts[0].d, pts[pts.length - 1].d)} days (${delta > 0 ? '+' : ''}${delta} ${bw.unit}).`;
        if (bw.target != null) body += ` ${r1(Math.abs(pts[pts.length - 1].v - bw.target))} ${bw.unit} ${pts[pts.length - 1].v > bw.target ? 'above' : 'below'} your ${bw.target} ${bw.unit} goal.`;
        out.push({ tone: 'info', title: 'Body weight', body });
      }
    }
    let low = null, hot = null;
    habitDefs().forEach((def) => {
      if (def.kind === 'number' && def.mode === 'track') return;
      const st = habitStats(def, 14);
      if (st && st.days >= 5 && st.pct < 60 && (!low || st.pct < low.st.pct)) low = { def, st };
      const sk = habitStreak(def);
      if (sk >= 5 && (!hot || sk > hot.sk)) hot = { def, sk };
    });
    if (low) out.push({ tone: 'warn', title: `${low.def.name} needs attention`, body: `On target ${low.st.hits} of the last ${low.st.days} days.` });
    if (hot) out.push({ tone: 'good', title: `${hot.def.name} streak`, body: `${hot.sk} days in a row.` });
    return out.slice(0, 8);
  }

  /* ================================================================= render */
  const view = $('#view');
  const CHECK = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function render(keepScroll) {
    const y = window.scrollY;
    let html;
    if (!state.ready) html = '<div class="splash">Loading your log…</div>';
    else if (state.tab === 'home') html = viewHome();
    else if (state.tab === 'habits') html = viewHabits();
    else if (state.tab === 'progress') html = viewProgress();
    else if (state.tab === 'history') html = viewHistory();
    else html = viewToday();
    view.innerHTML = html;
    if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
    updateChrome();
  }

  function softRender() {
    const a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && view.contains(a)) { updateChrome(); return; }
    render(true);
  }

  /* ----------------------------------------------------------------- home */
  const BRAND_A = '#f6dc7a', BRAND_B = '#e0a020', GYM_COLOR = '#ff4d4d', ALL_COLOR = '#e8c547';
  const goalDefs = () => habitDefs().filter((d) => d.kind === 'check' || (d.target != null && d.mode !== 'track'));

  function habitLevel(def, v) {
    if (v == null) return 0;
    if (def.kind === 'check') return v > 0 ? 4 : 0;
    if (def.target == null || def.mode === 'track') return 3;
    if (def.mode === 'atmost') return v <= def.target ? 4 : 1;
    const r = v / def.target;
    return r >= 1 ? 4 : r >= 0.75 ? 3 : r >= 0.5 ? 2 : 1;
  }
  function habitLabel(def, v) {
    if (v == null) return 'Not logged';
    if (def.kind === 'check') return v > 0 ? 'Done' : 'Not done';
    const base = `${v} ${def.unit || ''}`.trim();
    if (def.target == null || def.mode === 'track') return base;
    return `${base} · ${habitHit(def, v) ? 'on target' : 'missed'}`;
  }
  function overallInfo(date) {
    const defs = goalDefs();
    const logged = defs.filter((d) => hv(date, d.id) != null).length;
    const hits = defs.filter((d) => habitHit(d, hv(date, d.id))).length;
    let level = 0;
    if (defs.length && logged) { const f = hits / defs.length; level = f >= 1 ? 4 : f >= 0.67 ? 3 : f >= 0.34 ? 2 : 1; }
    return { level, hits, total: defs.length, logged };
  }
  function gymInfo(date) {
    const s = sessions()[date];
    if (s && s.type === 'rest') return { level: 'rest', label: 'Rest day' };
    if (hasWork(s)) {
      const n = Object.keys(s.exercises).length;
      return { level: n >= 6 ? 4 : n >= 4 ? 3 : n >= 2 ? 2 : 1, label: `${typeName(s.type)}, ${n} exercise${n === 1 ? '' : 's'}` };
    }
    return { level: 0, label: 'No workout' };
  }
  function perfectStreak() {
    let n = 0, d = state.today;
    if (overallInfo(d).level !== 4) d = shiftStr(d, -1);
    while (overallInfo(d).level === 4 && n < 3650) { n++; d = shiftStr(d, -1); }
    return n;
  }
  function gymWeekStreak() {
    const dates = gymDates();
    if (!dates.length) return 0;
    let w = mondayOf(state.today), n = 0;
    const inWeek = (m) => dates.some((d) => d >= m && d <= shiftStr(m, 6));
    if (!inWeek(w)) w = shiftStr(w, -7);
    while (inWeek(w) && n < 520) { n++; w = shiftStr(w, -7); }
    return n;
  }

  function homeWeeks() {
    const w = view.clientWidth || 0;
    if (!w) return 20;
    const avail = w - 32 - 34 - 30;   // main padding, card padding + border, weekday gutter
    return Math.max(12, Math.min(52, Math.floor((avail + 3) / 16)));
  }

  function ghGrid(key, W, levelOf, labelOf) {
    const start = shiftStr(mondayOf(state.today), -7 * (W - 1));
    let months = '', lastM = -1, lastCol = -10;
    for (let c = 0; c < W; c++) {
      const m = parseDate(shiftStr(start, c * 7)).getMonth();
      if (m !== lastM) {
        if (c === 0 || c - lastCol >= 3) {
          months += `<span style="grid-column:${c + 1} / span ${Math.min(3, W - c)}">${parseDate(shiftStr(start, c * 7)).toLocaleDateString('en-IN', { month: 'short' })}</span>`;
          lastCol = c;
        }
        lastM = m;
      }
    }
    const sel = state.homeSel && state.homeSel.key === key ? state.homeSel.date : null;
    let cells = '';
    for (let c = 0; c < W; c++) {
      for (let r = 0; r < 7; r++) {
        const d = shiftStr(start, c * 7 + r);
        if (d > state.today) { cells += '<i class="gc fut"></i>'; continue; }
        const lv = levelOf(d);
        let cls = 'gc ' + (lv === 'rest' ? 'rest' : 'c' + lv);
        if (d === state.today) cls += ' today';
        if (d === sel) cls += ' sel';
        cells += `<i class="${cls}" data-act="h-cell" data-key="${esc(key)}" data-date="${d}" title="${esc(fmtDate(d) + ' · ' + labelOf(d))}"></i>`;
      }
    }
    const days = ['Mon', '', 'Wed', '', 'Fri', '', ''].map((t) => `<span>${t}</span>`).join('');
    return `<div class="gh" style="--W:${W}"><div class="gh-m">${months}</div><div class="gh-d" aria-hidden="true">${days}</div><div class="gh-g">${cells}</div></div>`;
  }

  function ghCard(o, W) {
    const sel = state.homeSel && state.homeSel.key === o.key ? state.homeSel.date : null;
    const cap = sel
      ? `<span class="gh-cap on"><b>${esc(fmtDate(sel))}</b> ${esc(o.labelOf(sel))} <button type="button" data-act="h-edit-day" data-key="${esc(o.key)}" data-date="${sel}">Edit</button></span>`
      : '<span class="gh-cap">Tap a square to see that day.</span>';
    const chips = o.chips.filter(Boolean).map((c) => `<span class="chip">${esc(c)}</span>`).join('');
    return `<section class="gh-card" style="--hc:${o.color}" aria-label="${esc(o.title)} daily grid">
      <div class="gh-top"><div><h3>${esc(o.title)}</h3><p>${esc(o.sub)}</p></div><div class="chips">${chips}</div></div>
      ${ghGrid(o.key, W, o.levelOf, o.labelOf)}
      <div class="gh-foot">${cap}<span class="gh-leg" aria-hidden="true">Less<i class="gc c0"></i><i class="gc c1"></i><i class="gc c2"></i><i class="gc c3"></i><i class="gc c4"></i>More</span></div>
    </section>`;
  }

  function todayRing(done, total) {
    const C = 2 * Math.PI * 50;
    const f = total ? done / total : 0;
    return `<svg class="ring${state.fresh ? ' anim' : ''}" viewBox="0 0 120 120" role="img" aria-label="${total ? `${done} of ${total} habits on target today` : 'No habit goals yet'}">
      <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${BRAND_A}"/><stop offset="1" stop-color="${BRAND_B}"/></linearGradient></defs>
      <circle class="ring-bg" cx="60" cy="60" r="50"/>
      ${f > 0 ? `<circle class="ring-fg" cx="60" cy="60" r="50" stroke="url(#rg)" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 60 60)"/>` : ''}
      <text class="ring-n" x="60" y="62" text-anchor="middle">${total ? `${done}/${total}` : '–'}</text>
      <text class="ring-l" x="60" y="80" text-anchor="middle">${total ? 'on target' : 'no goals'}</text></svg>`;
  }

  function viewHome() {
    const W = homeWeeks();
    state.homeW = W;
    const fresh = state.fresh;
    const today = state.today;
    const hr = new Date().getHours();
    const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    const ov = overallInfo(today);
    const ts = sessions()[today];
    const wk = gymDates().filter((d) => d >= mondayOf(today)).length;
    let best = null;
    goalDefs().forEach((d) => { const n = habitStreak(d); if (n > 0 && (!best || n > best.n)) best = { n, name: d.name }; });
    let perfect30 = 0;
    for (let i = 0; i < 30; i++) if (overallInfo(ago(i)).level === 4) perfect30++;
    const todayBtn = hasWork(ts) ? `Continue ${typeName(ts.type)}` : (ts && ts.type === 'rest' ? 'Rest day logged' : 'Log workout');

    const hero = `<section class="hero">
      <div class="hero-l">${todayRing(ov.hits, ov.total)}
        <div><h1>${greet}</h1><p>${esc(fmtDate(today, true))}</p>
        <p class="hero-s">${hasWork(ts) ? `${esc(typeName(ts.type))} logged today.` : ts && ts.type === 'rest' ? 'Rest day.' : 'No workout logged yet.'}</p></div></div>
      <div class="hero-r">
        <div class="tiles">
          <div class="tile"><b>${wk}</b><span>Workouts this week</span></div>
          <div class="tile"><b>${best ? best.n : 0}</b><span>${best ? esc(best.name) + ' streak' : 'Best habit streak'}</span></div>
          <div class="tile"><b>${perfect30}</b><span>Perfect days, 30d</span></div>
        </div>
        <div class="hero-btns"><button type="button" class="btn" data-act="go-tab" data-tab="today">${esc(todayBtn)}</button>
          <button type="button" class="btn alt" data-act="go-tab" data-tab="habits">Log habits</button></div>
      </div></section>`;

    const cards = [];
    if (goalDefs().length) {
      cards.push(ghCard({
        key: 'all', title: 'All habits', color: ALL_COLOR,
        sub: 'Each square is how many of your goals you hit that day',
        chips: [perfectStreak() ? `${perfectStreak()} day perfect streak` : '', `${perfect30} perfect in 30d`],
        levelOf: (d) => overallInfo(d).level,
        labelOf: (d) => { const o = overallInfo(d); return o.logged ? `${o.hits} of ${o.total} on target` : 'Nothing logged'; },
      }, W));
    }
    const gTotal = gymDates().length, gws = gymWeekStreak();
    cards.push(ghCard({
      key: 'gym', title: 'Workouts', color: GYM_COLOR,
      sub: 'Darker means more exercises logged. Hollow is a rest day',
      chips: [`${wk} this week`, `${gTotal} total`, gws ? `${gws} week streak` : ''],
      levelOf: (d) => gymInfo(d).level, labelOf: (d) => gymInfo(d).label,
    }, W));
    habitDefs().forEach((def) => {
      const st = habitStats(def, 30), sk = habitStreak(def);
      const track = def.kind === 'number' && (def.mode === 'track' || def.target == null);
      let chips;
      if (track) {
        const lastD = [...Array(120).keys()].map((i) => ago(i)).find((d) => hv(d, def.id) != null);
        chips = [lastD ? `Latest ${hv(lastD, def.id)} ${def.unit}` : '', st ? `${st.hits} of ${st.days} days logged` : ''];
      } else chips = [sk >= 1 ? `${sk} day streak` : '', st ? `${st.pct}% last 30d` : ''];
      cards.push(ghCard({
        key: def.id, title: def.name, color: def.color || ALL_COLOR, sub: goalText(def), chips,
        levelOf: (d) => habitLevel(def, hv(d, def.id)),
        labelOf: (d) => habitLabel(def, hv(d, def.id)),
      }, W));
    });
    if (state.fresh) state.fresh = false;
    return hero + `<div class="gh-list${fresh ? ' reveal' : ''}">${cards.join('')}</div>` +
      (!habitDefs().length ? '<p class="hint">Add habits from the Habits tab and each one gets its own grid here.</p>' : '');
  }

  /* ---------------------------------------------------------------- today */
  function weekStrip() {
    const mon = mondayOf(state.today);
    const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const cells = letters.map((l, i) => {
      const ds = shiftStr(mon, i);
      const s = sessions()[ds];
      const future = ds > state.today;
      let cls = 'wd';
      if (s && s.type === 'rest') cls += ' rest';
      else if (hasWork(s)) cls += ' gym';
      else if (s) cls += ' picked';
      if (ds === state.today) cls += ' today';
      if (ds === state.date) cls += ' sel';
      const color = s ? typeColor(s.type) : 'transparent';
      return `<button type="button" class="${cls}" style="--c:${color}" data-act="goto" data-date="${ds}" ${future ? 'disabled' : ''} aria-label="${esc(fmtDate(ds))}${s ? ', ' + esc(typeName(s.type)) : ''}"><span class="l">${l}</span><span class="dot"></span></button>`;
    }).join('');
    const n = gymDates().filter((d) => d >= mon && d <= shiftStr(mon, 6)).length;
    return `<div class="strip" role="group" aria-label="This week">${cells}<span class="strip-n"><b>${n}</b> this week</span></div>`;
  }

  function viewToday() {
    const d = state.date;
    const isToday = d === state.today;
    const s = sessions()[d];
    let html = weekStrip();
    if (!isToday) html += `<div class="banner"><span>Editing ${esc(fmtDate(d))}</span><button type="button" data-act="go-today">Back to today</button></div>`;
    else if (!hasToken()) html += '<button type="button" class="banner warn" data-act="settings"><span>Autosave to GitHub is off.</span><b>Connect</b></button>';

    if (!s || state.changing) return html + viewPicker(d, s);
    if (s.type === 'rest') return html + viewRest();
    return html + viewSession(d, s);
  }

  function viewRest() {
    return `<section class="rest"><h1>Rest day</h1><p>Logged as a rest day. It doesn't count towards your gym days.</p>
      <div class="row-btns"><button type="button" class="btn alt" data-act="change">I trained after all</button>
      <button type="button" class="btn danger" data-act="clear-day">Remove</button></div></section>`;
  }

  function viewPicker(d, s) {
    const isToday = d === state.today;
    const next = upNextId();
    const plates = R.days.map((day) => {
      let sub;
      if (day.custom) sub = 'Build your own';
      else { const lt = lastTrained(day.id); sub = lt ? `Trained ${sinceText(lt)}` : 'Not trained yet'; }
      return `<button type="button" class="plate" style="--c:${day.color}" data-act="pick" data-type="${day.id}">
        ${day.id === next && !s ? '<span class="tag">Up next</span>' : ''}
        <span class="nm">${esc(day.name)}</span><span class="sb">${esc(sub)}</span></button>`;
    }).join('') + `<button type="button" class="plate restp" data-act="pick" data-type="rest"><span class="nm">Rest</span><span class="sb">Take the day off</span></button>`;
    return `<section class="ask">
      <h1>${isToday ? 'What are you training today?' : `What did you train on ${esc(fmtDate(d))}?`}</h1>
      <p class="date">${esc(fmtDate(d, true))}. Any workout, any order.</p>
      <div class="plates">${plates}</div>
      ${state.changing ? '<button type="button" class="link" data-act="cancel-change">Keep current workout</button>' : ''}
    </section>`;
  }

  function viewSession(d, s) {
    const day = dayById(s.type);
    if (!day) {
      return `<section class="rest"><h1>Unknown workout</h1><p>This day was logged with a workout type that is not in your regimen any more (“${esc(s.type)}”).</p>
        <button type="button" class="btn alt" data-act="change">Pick a workout</button></section>`;
    }
    const listed = new Set(day.exercises.map((e) => e.name));
    const addedNames = Object.keys(s.exercises).filter((n) => !listed.has(n));
    const logged = Object.keys(s.exercises).length;
    let lastGroup = null;
    const cards = day.exercises.map((ex) => {
      let head = '';
      if (ex.group !== lastGroup) { head = `<h2 class="grp">${esc(ex.group || 'Exercises')}</h2>`; lastGroup = ex.group; }
      return head + exCard(ex, s, d);
    }).join('');
    const added = addedNames.length
      ? `<h2 class="grp">${day.custom ? 'Exercises' : 'Added by you'}</h2>` + addedNames.map((n) => exCard(exerciseInfo(n), s, d)).join('')
      : (day.custom ? '<p class="hint">Nothing here yet. Add the exercises you did.</p>' : '');
    return `<section class="sess" style="--c:${day.color}">
      <div class="sess-head"><span class="disc"></span><div><h1>${esc(day.name)}</h1><p class="meta">${esc(fmtDate(d, true))}, gym day ${dayNumber(d)}</p></div></div>
      <div class="sess-bar"><span>${logged} exercise${logged === 1 ? '' : 's'} logged</span>
        <button type="button" data-act="change">Change workout</button></div>
      ${cards}${added}
      <button type="button" class="add big" data-act="add-ex">Add an exercise</button>
      <label class="notes"><span>Notes</span><textarea class="note" rows="2" placeholder="How did it feel? Anything to remember next time?">${esc(s.note || '')}</textarea></label>
      <div class="danger-zone"><button type="button" class="btn danger" data-act="clear-day">Clear this day</button></div>
    </section>`;
  }

  function exCard(ex, s, d) {
    const rec = s.exercises[ex.name];
    const on = !!rec;
    const last = lastFor(ex.name, d);
    const distinct = new Set(ex.targets).size > 1;
    const tgt = ex.custom ? '' : (ex.unit === 'sec' ? `${ex.sets} × ${ex.targets[0]}s` : (distinct ? `${ex.sets} sets` : `${ex.sets} × ${ex.targets[0]}`));
    const sub = distinct ? ex.targets.join(' / ') : '';
    const lastTxt = last ? `Last ${fmtDate(last.date)}: ${fmtSets(last.sets, ex)}` : '';
    let sets = '';
    if (on) {
      if (!rec.sets || !rec.sets.length) rec.sets = blankSets(ex);
      const lw = last ? last.sets.map((x) => x.w) : [];
      const allBlank = rec.sets.every((x) => x.w == null && x.r == null);
      sets = '<div class="sets">' + rec.sets.map((st, i) => {
        const wph = lw.length ? (lw[i] != null ? lw[i] : lw[lw.length - 1]) : null;
        const rph = ex.targets[i] != null && ex.targets[i] !== '' ? ex.targets[i] : (ex.targets[ex.targets.length - 1] || '0');
        const wInput = ex.unit === 'sec' ? '' :
          `<label class="f"><input class="w" type="text" inputmode="decimal" autocomplete="off" value="${esc(fmtNum(st.w))}" placeholder="${esc(wph != null ? wph : (ex.bodyweight ? 'BW' : '0'))}" aria-label="Set ${i + 1} weight in ${unit}"><span>${unit}</span></label>`;
        return `<div class="set${ex.unit === 'sec' ? ' single' : ''}" data-i="${i}">
          <span class="n">${i + 1}</span>${wInput}
          <label class="f"><input class="r" type="text" inputmode="numeric" autocomplete="off" value="${esc(fmtNum(st.r))}" placeholder="${esc(rph)}" aria-label="Set ${i + 1} ${ex.unit === 'sec' ? 'seconds' : 'reps'}"><span>${ex.unit === 'sec' ? 'sec' : 'reps'}</span></label>
          <button type="button" class="x" data-act="rm-set" aria-label="Remove set ${i + 1}">×</button></div>`;
      }).join('') +
        `<div class="set-btns">${last && allBlank ? '<button type="button" class="add" data-act="same-last">Same as last time</button>' : ''}<button type="button" class="add" data-act="add-set">Add set</button></div></div>`;
    }
    return `<article class="ex${on ? ' on' : ''}" data-ex="${esc(ex.name)}" style="--c:${on ? 'var(--c)' : 'inherit'}">
      <button type="button" class="ex-head" data-act="toggle" aria-pressed="${on}">
        <span class="box">${CHECK}</span>
        <span class="ex-txt"><span class="ex-name">${esc(ex.name)}</span>
          ${lastTxt || sub ? `<span class="ex-sub">${esc(lastTxt || sub)}</span>` : ''}</span>
        ${tgt ? `<span class="ex-tgt">${esc(tgt)}</span>` : ''}
      </button>${sets}</article>`;
  }

  /* --------------------------------------------------------------- habits */
  function viewHabits() {
    const d = state.hdate;
    const isToday = d === state.today;
    const defs = habitDefs();
    let html = `<div class="hdate"><button type="button" data-act="h-prev" aria-label="Previous day">‹</button>
      <div><b>${isToday ? 'Today' : esc(fmtDate(d))}</b><span>${esc(fmtDate(d, true))}</span></div>
      <button type="button" data-act="h-next" aria-label="Next day" ${isToday ? 'disabled' : ''}>›</button></div>`;
    if (!defs.length) html += '<div class="empty"><h2>No habits yet</h2><p>Add the things you want to track every day: water, protein, sleep, stretching, anything.</p></div>';
    html += '<div class="hgrid">' + defs.map((def) => habitCard(def, d)).join('') + '</div>';
    html += '<button type="button" class="add big" data-act="h-manage">Add or edit habits</button>';
    return html;
  }

  function habitCard(def, d) {
    const v = hv(d, def.id);
    const hit = habitHit(def, v);
    const streak = habitStreak(def);
    const dots = Array.from({ length: 7 }, (_, i) => {
      const ds = shiftStr(d, i - 6);
      const h = habitHit(def, hv(ds, def.id));
      return `<span class="dd${h ? ' on' : ''}${ds === d ? ' cur' : ''}" title="${esc(fmtDate(ds))}"><em>${'SMTWTFS'[parseDate(ds).getDay()]}</em></span>`;
    }).join('');
    const subBits = [goalText(def)];
    if (streak >= 2) subBits.push(`${streak} day streak`);
    if (def.kind === 'number' && def.mode === 'track') {
      const prev = [...Array(60).keys()].map((i) => shiftStr(d, -(i + 1))).find((x) => hv(x, def.id) != null);
      if (prev && v != null) { const dl = r1(v - hv(prev, def.id)); subBits.push(`${dl > 0 ? '+' : ''}${dl} ${def.unit} since ${fmtShort(prev)}`); }
    }
    let ctl;
    if (def.kind === 'check') {
      ctl = `<button type="button" class="tick${hit ? ' on' : ''}" data-act="h-tick">${hit ? 'Done' : 'Mark as done'}</button>`;
    } else {
      const pct = def.target && def.mode !== 'track' && v != null ? Math.min(100, Math.round((v / def.target) * 100)) : 0;
      ctl = `<div class="hb-ctl"><button type="button" class="step" data-act="h-dec" aria-label="Decrease">−</button>
        <label class="f big"><input class="hv" type="text" inputmode="decimal" autocomplete="off" value="${esc(fmtNum(v))}" placeholder="0" aria-label="${esc(def.name)} in ${esc(def.unit)}"><span>${esc(def.unit)}</span></label>
        <button type="button" class="step" data-act="h-inc" aria-label="Increase">+</button></div>
        ${def.target != null && def.mode !== 'track' ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ''}`;
    }
    return `<article class="hb${hit ? ' hit' : ''}" data-h="${esc(def.id)}" style="--hc:${def.color || '#6366f1'}">
      <div class="hb-top"><div><div class="hb-name">${esc(def.name)}</div><div class="hb-sub">${esc(subBits.join(' · '))}</div></div>
        <span class="hb-ok" aria-hidden="true">${CHECK}</span></div>
      ${ctl}<div class="dots" aria-label="Last 7 days">${dots}</div></article>`;
  }

  /* ------------------------------------------------------------- progress */
  function heatmap() {
    const weeks = 16;
    const start = shiftStr(mondayOf(state.today), -7 * (weeks - 1));
    let cells = '';
    for (let c = 0; c < weeks; c++) {
      for (let r = 0; r < 7; r++) {
        const ds = shiftStr(start, c * 7 + r);
        if (ds > state.today) { cells += '<i class="hc future"></i>'; continue; }
        const s = sessions()[ds];
        let cls = 'hc';
        if (s && s.type === 'rest') cls += ' rest'; else if (hasWork(s)) cls += ' gym';
        if (ds === state.today) cls += ' today';
        cells += `<i class="${cls}" style="--c:${s ? typeColor(s.type) : 'transparent'}" title="${esc(fmtDate(ds))}${s ? ' · ' + esc(typeName(s.type)) : ''}"></i>`;
      }
    }
    const legend = R.days.map((d) => `<span><i style="background:${d.color}"></i>${esc(d.name)}</span>`).join('') + '<span><i class="ring"></i>Rest</span>';
    return `<div class="hm" style="grid-template-columns:repeat(${weeks},1fr)">${cells}</div><div class="legend">${legend}</div>`;
  }

  function weeklyBars() {
    const items = [];
    const mon = mondayOf(state.today);
    const dates = gymDates();
    for (let w = 11; w >= 0; w--) {
      const a = shiftStr(mon, -7 * w), b = shiftStr(a, 6);
      items.push({ label: `Week of ${fmtShort(a)}`, short: fmtShort(a).replace(' ', ' '), value: dates.filter((d) => d >= a && d <= b).length });
    }
    return barChart(items, { color: 'var(--ink)', label: 'Gym days per week' });
  }

  function insightsCard() {
    const list = insights();
    if (!list.length) return '<section class="card span2"><h2>Insights</h2><p class="hint">Log a few sessions and habits. Patterns, personal bests and stalls show up here.</p></section>';
    return `<section class="card span2"><h2>Insights</h2><ul class="ins">${list.map((i) => `<li class="${i.tone}"><b>${esc(i.title)}</b><span>${esc(i.body)}</span></li>`).join('')}</ul></section>`;
  }

  function liftCard() {
    const names = allNames().filter((n) => exerciseSeries(n, 'top').length);
    if (!names.length) return '<section class="card"><h2>Lift progress</h2><p class="hint">Log weights on any exercise and its progress chart appears here.</p></section>';
    let sel = state.prog.exercise;
    if (!names.includes(sel)) sel = names.slice().sort((a, b) => exerciseSeries(b, 'top').length - exerciseSeries(a, 'top').length)[0];
    state.prog.exercise = sel;
    const mode = exerciseMode(sel);
    const metric = mode === 'weight' ? state.prog.metric : 'top';
    const ser = exerciseSeries(sel, metric);
    const u = mode === 'time' ? 'sec' : mode === 'reps' ? 'reps' : (metric === 'vol' ? `${unit} × reps` : unit);
    const first = ser[0], lastp = ser[ser.length - 1];
    const best = Math.max(...ser.map((p) => p.y));
    const delta = r1(lastp.y - first.y);
    const opts = names.map((n) => `<option value="${esc(n)}"${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
    const seg = mode === 'weight' ? `<div class="seg" role="group" aria-label="Metric">${[['top', 'Top set'], ['1rm', 'Est. 1RM'], ['vol', 'Volume']].map(([m, l]) => `<button type="button" class="${m === metric ? 'on' : ''}" data-act="p-metric" data-m="${m}">${l}</button>`).join('')}</div>` : '';
    return `<section class="card"><h2>Lift progress</h2>
      <select class="filter" id="p-ex" aria-label="Exercise">${opts}</select>${seg}
      <div class="kpis"><div><b>${r1(best)}</b><span>Best ${esc(u)}</span></div><div><b>${r1(lastp.y)}</b><span>Latest</span></div>
        <div><b>${delta > 0 ? '+' : ''}${delta}</b><span>Since ${esc(fmtShort(first.d))}</span></div><div><b>${ser.length}</b><span>Sessions</span></div></div>
      ${lineChart(ser, { color: dominantColor(sel), unit: u, label: `${sel} progress` })}
      ${metric === '1rm' ? '<p class="cap">Estimated with the Epley formula: weight × (1 + reps ÷ 30).</p>' : ''}
    </section>`;
  }

  function consistencyCard() {
    const dates = gymDates();
    if (!dates.length) return '';
    const since = ago(56);
    const counts = {};
    dates.filter((d) => d > since).forEach((d) => { const t = sessions()[d].type; counts[t] = (counts[t] || 0) + 1; });
    const rows = R.days.filter((d) => counts[d.id]).map((d) => ({ label: d.name, pct: 0, value: counts[d.id], color: d.color, n: counts[d.id] }));
    const mx = Math.max(1, ...rows.map((r) => r.n));
    rows.forEach((r) => { r.pct = (r.n / mx) * 100; });
    return `<section class="card"><h2>Consistency</h2>
      <p class="cap">Last 16 weeks. Each square is a day, coloured by the workout you did.</p>${heatmap()}
      <h3>Gym days per week</h3>${weeklyBars()}
      ${rows.length ? `<h3>Workout mix, last 8 weeks</h3>${hbars(rows)}` : ''}</section>`;
  }

  function habitTrendCard() {
    const defs = habitDefs();
    if (!defs.length) return '';
    let sel = defs.find((d) => d.id === state.prog.habit) || defs[0];
    state.prog.habit = sel.id;
    const opts = defs.map((d) => `<option value="${esc(d.id)}"${d.id === sel.id ? ' selected' : ''}>${esc(d.name)}</option>`).join('');
    let chart = '';
    if (sel.kind === 'number') {
      const span = sel.mode === 'track' ? 90 : 30;
      const pts = [];
      for (let i = span - 1; i >= 0; i--) { const v = hv(ago(i), sel.id); if (v != null) pts.push({ d: ago(i), y: v }); }
      chart = pts.length ? lineChart(pts, { goal: sel.target != null ? sel.target : undefined, unit: sel.unit, color: 'var(--ink)', markBest: false, label: `${sel.name} trend` }) + `<p class="cap">Last ${span} days.</p>` : '<p class="hint">No entries yet.</p>';
    } else {
      const items = [];
      const mon = mondayOf(state.today);
      for (let w = 11; w >= 0; w--) {
        const a = shiftStr(mon, -7 * w);
        let n = 0; for (let i = 0; i < 7; i++) if (habitHit(sel, hv(shiftStr(a, i), sel.id))) n++;
        items.push({ label: `Week of ${fmtShort(a)}`, short: fmtShort(a).replace(' ', ' '), value: n });
      }
      chart = barChart(items, { label: `${sel.name} per week` }) + '<p class="cap">Days done per week.</p>';
    }
    const rows = [];
    defs.forEach((def) => {
      if (def.kind === 'number' && def.mode === 'track') return;
      const st = habitStats(def, 30);
      if (st) rows.push({ label: def.name, pct: st.pct, value: `${st.pct}%`, color: st.pct >= 80 ? 'var(--ok)' : st.pct >= 50 ? 'var(--warn)' : 'var(--bad)' });
    });
    return `<section class="card"><h2>Habits</h2><select class="filter" id="p-habit" aria-label="Habit">${opts}</select>${chart}
      ${rows.length ? `<h3>On target, last 30 days</h3>${hbars(rows)}` : ''}</section>`;
  }

  function viewProgress() {
    const anyHabit = Object.keys(state.log.habitDays).length > 0;
    if (!gymDates().length && !anyHabit) {
      return '<div class="empty"><h2>Nothing to chart yet</h2><p>Log a workout or a habit and your progress shows up here: lift charts, a training heatmap, habit trends and insights.</p></div>';
    }
    return '<div class="cols">' + insightsCard() + liftCard() + consistencyCard() + habitTrendCard() + '</div>';
  }

  /* -------------------------------------------------------------- history */
  function viewHistory() {
    const dates = gymDates().reverse();
    const mon = mondayOf(state.today);
    const wk = gymDates().filter((d) => d >= mon).length;
    const month = gymDates().filter((d) => d.slice(0, 7) === state.today.slice(0, 7)).length;
    let html = `<div class="stats">
      <div class="stat"><b>${dates.length}</b><span>Gym days</span></div>
      <div class="stat"><b>${wk}</b><span>This week</span></div>
      <div class="stat"><b>${month}</b><span>This month</span></div></div>`;
    if (!dates.length) {
      return html + `<div class="empty"><h2>No gym days yet</h2><p>Pick today's workout and log your first exercise. It shows up here.</p></div>`;
    }
    const opts = ['<option value="">All exercises</option>'].concat(allNames().map((n) => `<option value="${esc(n)}"${state.filter === n ? ' selected' : ''}>${esc(n)}</option>`)).join('');
    html += `<select class="filter" id="filter" aria-label="Filter by exercise">${opts}</select>`;

    let list = dates;
    if (state.filter) {
      list = dates.filter((d) => sessions()[d].exercises[state.filter]);
      let best = null;
      list.forEach((d) => setsOn(sessions()[d], state.filter).forEach((x) => { if (x.w != null && (!best || x.w > best.w)) best = { w: x.w, r: x.r, d }; }));
      if (best) html += `<p class="best">Heaviest set: <b>${best.w} ${unit}${best.r != null ? ` × ${best.r}` : ''}</b> on ${esc(fmtDate(best.d))}</p>`;
      if (!list.length) html += '<p class="best">No sessions with this exercise yet.</p>';
    }

    html += '<div class="hgrid">' + list.map((d) => {
      const s = sessions()[d];
      const names = Object.keys(s.exercises).filter((n) => !state.filter || n === state.filter);
      const lines = names.map((n) => {
        const sets = s.exercises[n].sets || [];
        return `<li><span>${esc(n)}</span><span>${sets.length ? esc(fmtSets(sets, exerciseInfo(n))) : '–'}</span></li>`;
      }).join('');
      return `<article class="hs" style="--c:${typeColor(s.type)}" data-date="${d}">
        <div class="hs-top"><span class="hs-type">${esc(typeName(s.type))}</span><span class="hs-day">${esc(fmtDate(d))}</span></div>
        <ul>${lines}</ul>${s.note ? `<p class="hs-note">${esc(s.note)}</p>` : ''}
        <div class="hs-act"><button type="button" data-act="hs-edit">Edit</button><button type="button" class="del" data-act="hs-del">Delete</button></div>
      </article>`;
    }).join('') + '</div>';
    return html;
  }

  const SYNC_TEXT = { idle: '', local: 'Local only', pending: 'Saving…', saving: 'Saving…', saved: 'Saved to GitHub', offline: 'Offline, saved here', error: 'Not saved' };

  function updateChrome() {
    $('#dayCount').textContent = gymDates().length;
    const b = $('#sync');
    b.dataset.s = state.sync;
    $('#syncText').textContent = state.sync === 'error' && state.syncMsg ? state.syncMsg : (SYNC_TEXT[state.sync] || (hasToken() ? 'Connected' : 'Local only'));
    b.title = state.syncMsg || '';
    document.querySelectorAll('.tab').forEach((t) => {
      if (t.dataset.tab === state.tab) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
  }

  /* ================================================================= events */
  function cardInfo(el) {
    const card = el.closest('[data-ex]');
    const s = sessions()[state.date];
    return card && s ? { card, s, name: card.dataset.ex, ex: exerciseInfo(card.dataset.ex) } : null;
  }

  function focusIn(name, last) {
    const card = Array.from(view.querySelectorAll('[data-ex]')).find((c) => c.dataset.ex === name);
    if (!card) return;
    const rows = card.querySelectorAll('.set');
    const row = last ? rows[rows.length - 1] : rows[0];
    const field = row && (row.querySelector('.w') || row.querySelector('.r'));
    if (field) field.focus({ preventScroll: false });
  }

  const habitById = (id) => habitDefs().find((h) => h.id === id);

  const actions = {
    pick(el) {
      const d = state.date;
      const type = el.dataset.type;
      const cur = sessions()[d];
      if (cur && cur.type !== type && Object.keys(cur.exercises).length &&
          !confirm(`Switching to ${typeName(type)} clears the exercises you logged for this day. Continue?`)) return;
      if (!cur || cur.type !== type) sessions()[d] = { type, exercises: {} };
      state.changing = false;
      touch(d);
      render();
    },
    change() { state.changing = true; render(); },
    'cancel-change'() { state.changing = false; render(); },
    goto(el) { state.date = el.dataset.date; state.tab = 'today'; state.changing = false; render(); },
    'go-today'() { state.date = state.today; state.changing = false; render(); },
    settings() { openSettings(); },
    toggle(el) {
      const i = cardInfo(el); if (!i) return;
      if (i.s.exercises[i.name]) {
        const hasData = (i.s.exercises[i.name].sets || []).some((x) => x.w != null || x.r != null);
        if (hasData && !confirm(`Remove ${i.name} from this day? Its logged sets will be deleted.`)) return;
        delete i.s.exercises[i.name];
        touch(state.date); render(true);
      } else {
        i.s.exercises[i.name] = { sets: blankSets(i.ex) };
        touch(state.date); render(true);
        focusIn(i.name, false);
      }
    },
    'add-set'(el) {
      const i = cardInfo(el); if (!i) return;
      i.s.exercises[i.name].sets.push({ w: null, r: null });
      touch(state.date); render(true);
      focusIn(i.name, true);
    },
    'rm-set'(el) {
      const i = cardInfo(el); if (!i) return;
      i.s.exercises[i.name].sets.splice(+el.closest('.set').dataset.i, 1);
      touch(state.date); render(true);
    },
    'same-last'(el) {
      const i = cardInfo(el); if (!i) return;
      const last = lastFor(i.name, state.date); if (!last) return;
      i.s.exercises[i.name].sets = last.sets.map((x) => ({ w: x.w != null ? x.w : null, r: x.r != null ? x.r : null }));
      touch(state.date); render(true);
    },
    'add-ex'() { openAddEx(); },
    'clear-day'() {
      if (!confirm('Clear this whole day? Everything logged for it will be deleted.')) return;
      delete sessions()[state.date];
      touch(state.date); state.changing = false; render();
    },
    'hs-edit'(el) {
      state.date = el.closest('[data-date]').dataset.date;
      state.tab = 'today'; state.changing = false; render();
    },
    'hs-del'(el) {
      const d = el.closest('[data-date]').dataset.date;
      if (!confirm(`Delete the log for ${fmtDate(d)}?`)) return;
      delete sessions()[d];
      touch(d); render(true);
    },
    'h-prev'() { state.hdate = shiftStr(state.hdate, -1); render(true); },
    'h-next'() { if (state.hdate < state.today) { state.hdate = shiftStr(state.hdate, 1); render(true); } },
    'h-inc'(el) { stepHabit(el, 1); },
    'h-dec'(el) { stepHabit(el, -1); },
    'h-tick'(el) {
      const def = habitById(el.closest('[data-h]').dataset.h); if (!def) return;
      setHabit(state.hdate, def.id, habitHit(def, hv(state.hdate, def.id)) ? null : 1);
      render(true);
    },
    'h-manage'() { openHabitSheet(); },
    'p-metric'(el) { state.prog.metric = el.dataset.m; render(true); },
    'go-tab'(el) {
      state.tab = el.dataset.tab; state.changing = false;
      if (state.tab === 'today') state.date = state.today;
      if (state.tab === 'habits') state.hdate = state.today;
      render();
    },
    'h-cell'(el) {
      const cur = state.homeSel;
      state.homeSel = cur && cur.key === el.dataset.key && cur.date === el.dataset.date ? null : { key: el.dataset.key, date: el.dataset.date };
      render(true);
    },
    'h-edit-day'(el) {
      const d = el.dataset.date;
      if (el.dataset.key === 'gym') { state.date = d; state.tab = 'today'; state.changing = false; }
      else { state.hdate = d; state.tab = 'habits'; }
      render();
    },
  };

  function stepHabit(el, dir) {
    const def = habitById(el.closest('[data-h]').dataset.h); if (!def) return;
    const cur = hv(state.hdate, def.id);
    const base = cur != null ? cur : (dir > 0 && def.mode === 'track' ? (lastKnown(def) || 0) - (def.step || 1) : 0);
    const next = Math.max(0, r1(base + dir * (def.step || 1)));
    setHabit(state.hdate, def.id, next);
    render(true);
  }
  function lastKnown(def) {
    for (let i = 0; i < 90; i++) { const v = hv(shiftStr(state.hdate, -i), def.id); if (v != null) return v; }
    return null;
  }

  view.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (t && actions[t.dataset.act]) actions[t.dataset.act](t, e);
  });

  view.addEventListener('input', (e) => {
    const el = e.target;
    if (el.matches('textarea.note')) {
      const s = sessions()[state.date]; if (!s) return;
      s.note = el.value; touch(state.date);
      return;
    }
    if (el.matches('input.hv')) {
      const art = el.closest('[data-h]'); const def = art && habitById(art.dataset.h); if (!def) return;
      const v = num(el.value);
      setHabit(state.hdate, def.id, v);
      art.classList.toggle('hit', habitHit(def, v));
      const bar = art.querySelector('.bar i');
      if (bar && def.target) bar.style.width = `${v == null ? 0 : Math.min(100, Math.round((v / def.target) * 100))}%`;
      return;
    }
    if (!el.matches('input.w, input.r')) return;
    const i = cardInfo(el); if (!i) return;
    const idx = +el.closest('.set').dataset.i;
    const rec = i.s.exercises[i.name];
    rec.sets[idx] = rec.sets[idx] || { w: null, r: null };
    rec.sets[idx][el.classList.contains('w') ? 'w' : 'r'] = num(el.value);
    touch(state.date);
  });

  view.addEventListener('change', (e) => {
    const id = e.target.id;
    if (id === 'filter') { state.filter = e.target.value; render(true); }
    else if (id === 'p-ex') { state.prog.exercise = e.target.value; render(true); }
    else if (id === 'p-habit') { state.prog.habit = e.target.value; render(true); }
  });

  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
    state.tab = t.dataset.tab; state.changing = false;
    if (state.tab === 'habits') state.hdate = state.today;
    render();
  }));
  $('#gear').addEventListener('click', openSettings);
  $('#sync').addEventListener('click', () => { if (!hasToken()) openSettings(); else flush(); });

  let rzTimer = null;
  window.addEventListener('resize', () => {
    if (state.tab !== 'home' || !state.ready) return;
    clearTimeout(rzTimer);
    rzTimer = setTimeout(() => { if (homeWeeks() !== state.homeW) render(true); }, 150);
  });

  window.addEventListener('online', () => { if (Object.keys(state.dirty).length) flush(); });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'hidden') { if (Object.keys(state.dirty).length) flush(); return; }
    const now = dateStr();
    if (now !== state.today) {   // app stayed open past midnight: ask again
      const wasToday = state.date === state.today;
      const hWasToday = state.hdate === state.today;
      state.today = now;
      if (wasToday) { state.date = now; state.changing = false; }
      if (hWasToday) state.hdate = now;
      render();
    }
    try { await pull(); softRender(); } catch (e) { /* offline is fine */ }
  });

  /* ================================================================== sheets */
  const sheet = $('#sheet');
  function openSheet(html) { sheet.hidden = false; sheet.innerHTML = `<div class="sheet-in" role="dialog" aria-modal="true">${html}</div>`; }
  function closeSheet() { sheet.hidden = true; sheet.innerHTML = ''; }
  sheet.addEventListener('click', (e) => { if (e.target === sheet) { const was = sheet.dataset.kind; closeSheet(); if (was === 'addex' || was === 'habits') render(true); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) { const was = sheet.dataset.kind; closeSheet(); if (was === 'addex' || was === 'habits') render(true); } });
  const msg = (text, cls) => { const m = $('#s-msg'); if (m) { m.textContent = text; m.className = 'msg ' + (cls || ''); } };

  /* --------------------------- add exercise */
  let addQ = '';
  let addKind = 'weight';

  function openAddEx() {
    addQ = ''; addKind = 'weight';
    sheet.dataset.kind = 'addex';
    openSheet(`<h2>Add an exercise</h2>
      <p>Pick from your regimen or any exercise you have logged before, or type a new one.</p>
      <input id="ex-q" class="search" type="text" autocomplete="off" autocapitalize="words" placeholder="Search or type a new exercise">
      <div id="ex-create"></div><div id="ex-list" class="pick-list"></div>
      <div class="btns"><button type="button" class="btn" id="ex-done">Done</button></div>`);
    $('#ex-q').addEventListener('input', (e) => { addQ = e.target.value; refreshExList(); });
    $('#ex-done').onclick = () => { closeSheet(); render(true); };
    $('#ex-list').addEventListener('click', (e) => {
      const b = e.target.closest('[data-name]'); if (!b) return;
      toggleSessionExercise(b.dataset.name);
      refreshExList();
    });
    $('#ex-create').addEventListener('click', (e) => {
      const k = e.target.closest('[data-xk]');
      if (k) { addKind = k.dataset.xk; refreshExList(); return; }
      if (e.target.closest('#ex-new')) createExercise();
    });
    refreshExList();
  }

  function toggleSessionExercise(name) {
    const s = sessions()[state.date]; if (!s) return;
    if (s.exercises[name]) {
      const hasData = (s.exercises[name].sets || []).some((x) => x.w != null || x.r != null);
      if (hasData && !confirm(`Remove ${name} from this day? Its logged sets will be deleted.`)) return;
      delete s.exercises[name];
    } else s.exercises[name] = { sets: blankSets(exerciseInfo(name)) };
    touch(state.date);
  }

  function createExercise() {
    const name = addQ.trim().replace(/\s+/g, ' ');
    if (!name) return;
    const existing = allNames().find((n) => n.toLowerCase() === name.toLowerCase());
    const final = existing || name;
    if (!existing) { state.log.custom.push({ name: final, kind: addKind }); touch('meta'); }
    const s = sessions()[state.date];
    if (s && !s.exercises[final]) { s.exercises[final] = { sets: blankSets(exerciseInfo(final)) }; touch(state.date); }
    addQ = ''; $('#ex-q').value = '';
    refreshExList();
  }

  function refreshExList() {
    const s = sessions()[state.date]; if (!s) return;
    const q = addQ.trim().toLowerCase();
    const meta = new Map();
    R.days.forEach((d) => d.exercises.forEach((e) => {
      const m = meta.get(e.name) || { name: e.name, from: [] };
      if (!m.from.includes(d.name)) m.from.push(d.name);
      meta.set(e.name, m);
    }));
    state.log.custom.forEach((c) => { if (!meta.has(c.name)) meta.set(c.name, { name: c.name, from: ['Yours'] }); });
    Object.values(sessions()).forEach((x) => Object.keys(x.exercises || {}).forEach((n) => { if (!meta.has(n)) meta.set(n, { name: n, from: ['Logged before'] }); }));
    const items = Array.from(meta.values()).filter((m) => !q || m.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
    $('#ex-list').innerHTML = items.map((m) => {
      const on = !!s.exercises[m.name];
      return `<button type="button" class="pick${on ? ' on' : ''}" data-name="${esc(m.name)}"><span class="box">${CHECK}</span><span class="pk-n">${esc(m.name)}</span><span class="pk-s">${esc(m.from.slice(0, 2).join(', '))}</span></button>`;
    }).join('') || '<p class="hint">No match in your list.</p>';
    const exact = Array.from(meta.keys()).some((n) => n.toLowerCase() === q);
    $('#ex-create').innerHTML = q && !exact
      ? `<div class="create"><div class="seg" role="group" aria-label="Exercise type">${[['weight', 'Weight and reps'], ['bodyweight', 'Bodyweight'], ['timed', 'Timed']].map(([k, l]) => `<button type="button" class="${k === addKind ? 'on' : ''}" data-xk="${k}">${l}</button>`).join('')}</div>
        <button type="button" class="btn" id="ex-new">Add “${esc(addQ.trim())}”</button></div>` : '';
  }

  /* --------------------------- habits manager */
  let hEdit = null;      // null | 'new' | habit id
  let hDraft = null;

  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'habit';

  function openHabitSheet() { hEdit = null; hDraft = null; sheet.dataset.kind = 'habits'; renderHabitSheet(); }

  function renderHabitSheet() {
    const defs = habitDefs();
    let body = `<h2>Habits</h2><p>Track anything daily. Ticks are yes or no. Numbers have an optional goal.</p>`;
    if (hEdit === null) {
      body += `<ul class="mgr">${defs.map((d) => `<li><div><b>${esc(d.name)}</b><span>${d.kind === 'check' ? 'Tick' : esc(goalText(d)) + (d.unit ? '' : '')}</span></div>
        <button type="button" class="lnk" data-hact="edit" data-id="${esc(d.id)}">Edit</button><button type="button" class="lnk del" data-hact="del" data-id="${esc(d.id)}">Delete</button></li>`).join('') || '<li class="hint">No habits yet.</li>'}</ul>
        <div class="btns"><button type="button" class="btn" data-hact="new">Add a habit</button><button type="button" class="btn alt" data-hact="close">Close</button></div>`;
    } else {
      const d = hDraft;
      body += `<label for="h-name">Name</label><input id="h-name" type="text" autocomplete="off" value="${esc(d.name)}" placeholder="e.g. Stretching">
        <label for="h-kind">Type</label><select id="h-kind" class="filter"><option value="check"${d.kind === 'check' ? ' selected' : ''}>Tick (done or not)</option><option value="number"${d.kind === 'number' ? ' selected' : ''}>Number (amount per day)</option></select>
        ${d.kind === 'number' ? `<div class="row2"><div><label for="h-unit">Unit</label><input id="h-unit" type="text" autocomplete="off" value="${esc(d.unit || '')}" placeholder="g, L, h, steps"></div>
          <div><label for="h-step">Step for + and −</label><input id="h-step" type="text" inputmode="decimal" value="${esc(fmtNum(d.step))}" placeholder="1"></div></div>
          <div class="row2"><div><label for="h-target">Goal (optional)</label><input id="h-target" type="text" inputmode="decimal" value="${esc(fmtNum(d.target))}" placeholder="e.g. 3"></div>
          <div><label for="h-mode">Goal means</label><select id="h-mode" class="filter"><option value="atleast"${d.mode === 'atleast' ? ' selected' : ''}>At least</option><option value="atmost"${d.mode === 'atmost' ? ' selected' : ''}>At most</option><option value="track"${d.mode === 'track' ? ' selected' : ''}>Just track</option></select></div></div>` : ''}
        <div class="msg" id="h-msg" role="status"></div>
        <div class="btns"><button type="button" class="btn" data-hact="save">Save habit</button><button type="button" class="btn alt" data-hact="back">Cancel</button></div>`;
    }
    openSheet(body);
  }

  function readHabitDraft() {
    if (!$('#h-name')) return;
    hDraft.name = $('#h-name').value;
    hDraft.kind = $('#h-kind').value;
    if (hDraft.kind === 'number') {
      hDraft.unit = $('#h-unit') ? $('#h-unit').value.trim() : hDraft.unit;
      hDraft.step = $('#h-step') ? num($('#h-step').value) : hDraft.step;
      hDraft.target = $('#h-target') ? num($('#h-target').value) : hDraft.target;
      hDraft.mode = $('#h-mode') ? $('#h-mode').value : hDraft.mode;
    }
  }

  sheet.addEventListener('change', (e) => {
    if (sheet.dataset.kind === 'habits' && e.target.id === 'h-kind') { readHabitDraft(); renderHabitSheet(); }
  });
  sheet.addEventListener('click', (e) => {
    if (sheet.dataset.kind !== 'habits') return;
    const b = e.target.closest('[data-hact]'); if (!b) return;
    const act = b.dataset.hact;
    if (act === 'close') { closeSheet(); render(true); }
    else if (act === 'new') { hEdit = 'new'; hDraft = { name: '', kind: 'number', unit: '', step: 1, target: null, mode: 'atleast' }; renderHabitSheet(); }
    else if (act === 'edit') { hEdit = b.dataset.id; hDraft = Object.assign({}, habitById(hEdit)); renderHabitSheet(); }
    else if (act === 'back') { hEdit = null; renderHabitSheet(); }
    else if (act === 'del') {
      const def = habitById(b.dataset.id);
      if (def && confirm(`Delete the habit “${def.name}”? Your past entries stay in the log file, but it disappears from the app.`)) {
        state.log.habitDefs = habitDefs().filter((x) => x.id !== def.id); touch('meta'); renderHabitSheet();
      }
    } else if (act === 'save') {
      readHabitDraft();
      const name = hDraft.name.trim();
      if (!name) { const m = $('#h-msg'); if (m) { m.textContent = 'Give the habit a name.'; m.className = 'msg bad'; } return; }
      const out = { name, kind: hDraft.kind };
      if (hDraft.kind === 'number') Object.assign(out, { unit: hDraft.unit || '', step: hDraft.step || 1, target: hDraft.target, mode: hDraft.target == null ? 'track' : (hDraft.mode || 'atleast') });
      if (hEdit === 'new') {
        let id = slug(name); const used = new Set(habitDefs().map((h) => h.id));
        while (used.has(id)) id += '-' + Math.random().toString(36).slice(2, 5);
        habitDefs().push(Object.assign({ id }, out));
        assignColors(habitDefs());
      } else {
        const i = habitDefs().findIndex((h) => h.id === hEdit);
        if (i >= 0) habitDefs()[i] = Object.assign({ id: hEdit, color: habitDefs()[i].color }, out);
      }
      touch('meta'); hEdit = null; renderHabitSheet();
    }
  });

  /* --------------------------- settings */
  function openSettings() {
    sheet.dataset.kind = 'settings';
    openSheet(`<h2 id="st">Settings</h2>
      <label for="s-theme">Theme</label>
      <select id="s-theme" class="filter"><option value="auto"${cfg.theme === 'auto' ? ' selected' : ''}>Match my phone</option><option value="light"${cfg.theme === 'light' ? ' selected' : ''}>Light</option><option value="dark"${cfg.theme === 'dark' ? ' selected' : ''}>Dark</option></select>
      <h3>GitHub autosave</h3>
      <p>Every change is saved straight into <b>${esc(cfg.path)}</b> in your repo. The token stays in this browser only.</p>
      <ol>
        <li>GitHub, Settings, Developer settings, Fine-grained tokens, Generate new token.</li>
        <li>Repository access: only this repo. Permissions: Contents, Read and write.</li>
        <li>Paste the token below.</li>
      </ol>
      <div class="row2">
        <div><label for="s-owner">Owner</label><input id="s-owner" type="text" autocapitalize="off" autocomplete="off" value="${esc(cfg.owner)}"></div>
        <div><label for="s-repo">Repo</label><input id="s-repo" type="text" autocapitalize="off" autocomplete="off" value="${esc(cfg.repo)}"></div>
      </div>
      <label for="s-token">Token</label>
      <input id="s-token" type="password" autocomplete="off" placeholder="${cfg.token ? 'Saved. Paste a new one to replace it' : 'github_pat_…'}">
      <div class="row2">
        <div><label for="s-branch">Branch (optional)</label><input id="s-branch" type="text" autocapitalize="off" autocomplete="off" placeholder="default branch" value="${esc(cfg.branch)}"></div>
        <div><label for="s-path">File path</label><input id="s-path" type="text" autocapitalize="off" autocomplete="off" value="${esc(cfg.path)}"></div>
      </div>
      <div class="msg" id="s-msg" role="status"></div>
      <div class="btns">
        <button type="button" class="btn" id="s-save">Save and test</button>
        <button type="button" class="btn alt" id="s-backup">Download backup</button>
        ${cfg.token ? '<button type="button" class="btn danger" id="s-off">Remove token</button>' : ''}
        <button type="button" class="btn alt" id="s-close">Close</button>
      </div>`);
    $('#s-close').onclick = closeSheet;
    $('#s-save').onclick = saveSettings;
    $('#s-backup').onclick = downloadBackup;
    $('#s-theme').onchange = (e) => { cfg.theme = e.target.value; lsSet(KEYS.cfg, cfg); applyTheme(); };
    const off = $('#s-off');
    if (off) off.onclick = () => { cfg.token = ''; lsSet(KEYS.cfg, cfg); setSync('local'); closeSheet(); render(true); };
  }

  async function saveSettings() {
    const prev = Object.assign({}, cfg);
    const next = {
      owner: $('#s-owner').value.trim(),
      repo: $('#s-repo').value.trim(),
      branch: $('#s-branch').value.trim(),
      path: $('#s-path').value.trim().replace(/^\/+/, '') || 'data/log.json',
      token: $('#s-token').value.trim() || cfg.token,
    };
    if (!next.owner || !next.repo || !next.token) { msg('Owner, repo and token are all needed.', 'bad'); return; }
    Object.assign(cfg, next);
    msg('Checking…');
    try {
      const r = await ghFetch(repoUrl(), { headers: ghHeaders(), cache: 'no-store' });
      if (r.status === 401) throw new GhError('GitHub rejected this token.', 401);
      if (r.status === 404) throw new GhError('Cannot see that repo. Check the owner and name, and that the token has access to it.', 404);
      if (!r.ok) throw new GhError(`GitHub error ${r.status}`, r.status);
      const info = await r.json();
      if (info.permissions && info.permissions.push === false) throw new GhError('This token can read the repo but not write to it. Give it Contents: Read and write.', 403);
      lsSet(KEYS.cfg, cfg);
      state.sha = null;
      await pull();
      msg(`Connected to ${cfg.owner}/${cfg.repo}. ${gymDates().length} gym days found.`, 'ok');
      setSync('saved');
      render(true);
      if (Object.keys(state.dirty).length) flush();
    } catch (e) {
      Object.assign(cfg, prev);
      msg(e.message === 'Offline' ? 'No connection. Try again when you are online.' : e.message, 'bad');
    }
  }

  function downloadBackup() {
    const blob = new Blob([serialize(state.log)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `iron-log-${dateStr()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ==================================================================== boot */
  async function init() {
    try { if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* ignore */ }
    render();
    updateChrome();
    const pulled = pull().catch((e) => { setSync(e.message === 'Offline' ? 'offline' : 'error', e.message); });
    await Promise.race([pulled, new Promise((r) => setTimeout(r, 5000))]);
    state.ready = true;
    render();
    if (Object.keys(state.dirty).length) scheduleSave(); else if (hasToken() && state.sync === 'idle') setSync('saved');
    pulled.then(() => { if (state.ready) softRender(); });
  }

  window.__ironlog = { state, cfg, serialize, flush, insights };   // handy for debugging in the browser console
  init();
})();
