import { MB, S, uid, mk, clamp, srcTime } from './core.js';
const kindOf = f => { const t = f.type || '', n = f.name.toLowerCase(); if (t.startsWith('image/')) return 'image'; if (t.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|oga|flac|opus)$/.test(n)) return 'audio'; if (t.startsWith('video/') || /\.(mp4|mov|mkv|webm|m4v|avi)$/.test(n)) return 'video'; return null; };
const loadEl = (tag, url) => new Promise((ok, no) => { const e = document.createElement(tag); e.preload = 'metadata'; e.muted = true; e.playsInline = true; const to = setTimeout(() => no(Error('délai')), 15000); e.onloadedmetadata = () => { clearTimeout(to); ok(e); }; e.onerror = () => { clearTimeout(to); no(Error('format')); }; e.src = url; });
export async function makeMedia(file, saved) {
  const kind = saved?.kind || kindOf(file); if (!kind) throw Error('format');
  const m = { id: saved?.id || uid(), name: saved?.name || file.name, kind, file, url: URL.createObjectURL(file), dur: 0, w: 0, h: 0, thumbs: [], peaks: null, audio: false, rev: 0 };
  if (kind === 'image') {
    const i = new Image(); i.src = m.url; await i.decode(); let w = i.naturalWidth || 1000, h = i.naturalHeight || 1000; const z = Math.min(1, 4096 / Math.max(w, h));
    if (z < 1 || !i.naturalWidth) { const c = mk(w * z, h * z); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); m.img = c; } else m.img = i;
    m.w = w; m.h = h; m.dur = 5; const tw = mk(160 * Math.min(1.6, w / h) / 1.6, 100); tw.getContext('2d').drawImage(m.img, 0, 0, tw.width, tw.height); m.thumbs = [{ t: 0, c: tw }]; return m;
  }
  try {
    m.input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
    m.vt = kind === 'video' ? await m.input.getPrimaryVideoTrack() : null; m.at = await m.input.getPrimaryAudioTrack();
    if (m.vt && !(await m.vt.canDecode())) m.vt = null; m.audio = !!m.at; if (m.at && !(await m.at.canDecode())) m.at = null;
    if (m.vt) m.first = await m.vt.getFirstTimestamp();
    m.mdur = await m.input.computeDuration();
  } catch (e) { m.vt = m.at = null; m.audio = true; }
  const e = await loadEl(kind === 'video' ? 'video' : 'audio', m.url);
  m.dur = isFinite(e.duration) ? e.duration : m.mdur || 1; m.w = e.videoWidth; m.h = e.videoHeight;
  if (kind === 'video' && !m.w) { m.kind = 'audio'; }
  e.removeAttribute('src'); e.load();
  return m;
}
/* vignettes puis forme d'onde, à la file */
let chain = Promise.resolve();
export const analyse = (m, cb) => { chain = chain.then(() => run(m, cb)).catch(e => console.warn('analyse', e)); return chain; };
async function run(m, cb) {
  if (m.dead) return;
  if (m.kind === 'video') {
    const n = clamp(Math.ceil(m.dur / .75), 1, 90), ts = Array.from({ length: n }, (_, i) => Math.min(m.dur - .05, (i + .5) * m.dur / n)).map(t => Math.max(t, m.first || 0)), th = 100, tw = Math.max(20, Math.round(th * m.w / m.h));
    const push = (t, s) => { const c = mk(tw, th); c.getContext('2d').drawImage(s, 0, 0, tw, th); m.thumbs.push({ t, c }); if (m.thumbs.length % 6 === 1) { m.rev++; cb(m); } };
    let ok = false;
    if (m.vt) try { let i = 0; for await (const r of new MB.CanvasSink(m.vt, { width: tw * 2, height: th * 2, fit: 'fill', poolSize: 2 }).canvasesAtTimestamps(ts)) { if (S.exporting) await idle(); if (r) push(ts[i], r.canvas); i++; } ok = m.thumbs.length > 0; } catch (e) { m.vt = null; }
    if (!ok) { const g = seeker(m); for (const t of ts) push(t, await g(t)); g.close(); }
    m.rev++; cb(m);
  }
  if (m.audio || m.kind === 'audio') {
    const R = 60, pk = new Float32Array(Math.ceil(m.dur * R) + 1); let mx = 0;
    const eat = (b, t0) => { const d = b.getChannelData(0), r = b.sampleRate, st = 2; for (let i = 0; i < d.length; i += st) { const k = Math.floor((t0 + i / r) * R), v = Math.abs(d[i]); if (k >= 0 && k < pk.length && v > pk[k]) { pk[k] = v; if (v > mx) mx = v; } } };
    try {
      if (m.at) { let n = 0; for await (const w of new MB.AudioBufferSink(m.at).buffers()) { if (S.exporting) await idle(); eat(w.buffer, w.timestamp); if (++n % 1500 === 0) { m.peaks = pk; m.pmax = mx; m.rev++; cb(m); } } }
      else eat(await decodeAll(m), 0);
    } catch (e) { if (!m.at) m.audio = m.kind === 'audio'; }
    m.peaks = pk; m.pmax = mx; m.rev++; cb(m);
  }
}
const idle = async () => { while (S.exporting) await new Promise(r => setTimeout(r, 300)); };
export async function decodeAll(m) { if (m.full) return m.full; const c = new OfflineAudioContext(2, 1, 48000); return m.full = await c.decodeAudioData(await m.file.arrayBuffer()); }
/* secours : recherche image par image avec l'élément vidéo */
export function seeker(m) {
  let e;
  const f = async t => {
    if (!e) { e = await loadEl('video', m.url); e.preload = 'auto'; }
    if (Math.abs(e.currentTime - t) > .001 || e.readyState < 2) await new Promise(r => { const to = setTimeout(r, 4000); e.onseeked = () => { clearTimeout(to); r(); }; e.currentTime = t + .001; });
    return e;
  };
  f.close = () => { if (e) { e.removeAttribute('src'); e.load(); } }; return f;
}
export const thumbAt = (m, t) => { let b = null, d = 1e9; for (const x of m.thumbs) { const k = Math.abs(x.t - t); if (k < d) { d = k; b = x; } } return b && b.c; };

/* ---------- lecteurs de l'aperçu ---------- */
export const A = { ctx: null };
export function audioCtx() {
  if (!A.ctx) { const C = window.AudioContext || window.webkitAudioContext; A.ctx = new C({ latencyHint: 'interactive' }); A.master = A.ctx.createGain(); A.an = [0, 1].map(() => { const n = A.ctx.createAnalyser(); n.fftSize = 1024; return n; }); const sp = A.ctx.createChannelSplitter(2); A.master.connect(A.ctx.destination); A.master.connect(sp); A.an.forEach((n, i) => sp.connect(n, i)); }
  if (A.ctx.state !== 'running') A.ctx.resume(); return A.ctx;
}
export const pool = new Map();
export function player(c) {
  let r = pool.get(c.id); const m = S.media.get(c.media); if (!m) return null;
  if (r && r.mid !== m.id) { drop(c.id); r = null; }
  if (!r) {
    const e = document.createElement(m.kind === 'video' ? 'video' : 'audio'); e.preload = 'auto'; e.playsInline = true; e.muted = true; e.src = m.url;
    r = { e, mid: m.id }; const d = () => { S.dirty = true; if (r.want != null && !S.playing && Math.abs(e.currentTime - r.want) > .004) { const w = r.want; r.want = null; e.currentTime = w; } };
    e.addEventListener('seeked', d); e.addEventListener('loadeddata', d); pool.set(c.id, r);
  }
  r.used = performance.now(); return r;
}
export function drop(id) { const r = pool.get(id); if (!r) return; r.e.pause(); r.node?.disconnect(); r.gain?.disconnect(); r.e.removeAttribute('src'); r.e.load(); pool.delete(id); }
export function wire(r) { if (r.node || !A.ctx) return; try { r.node = A.ctx.createMediaElementSource(r.e); r.gain = A.ctx.createGain(); r.gain.gain.value = 0; r.node.connect(r.gain).connect(A.master); r.e.muted = false; } catch (e) { console.warn(e); } }
export function seek(r, t) { t += .001; if (r.at === t) return; r.at = t; if (r.e.seeking || r.e.readyState < 1) { r.want = t; if (r.e.readyState < 1) { try { r.e.currentTime = t; } catch (e) { } } } else { r.want = null; r.e.currentTime = t; } }
export function evict(keep) { if (pool.size <= 12) return; [...pool].filter(([id]) => !keep.has(id)).sort((a, b) => a[1].used - b[1].used).slice(0, pool.size - 12).forEach(([id]) => drop(id)); }
