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
export const analyse = (m, cb, onProxy) => {
  let seen; const thumbs = new Promise(r => seen = r);
  chain = chain.then(() => run(m, cb, seen)).catch(e => console.warn('analyse', e)).finally(seen);
  if (onProxy && !m.proxy && m.kind === 'video') { m.wait = m.quick = true; thumbs.then(() => { queue.push({ m, cb, onProxy }); pump(); }); }
  return chain;
};
/* copies légères pour l'aperçu : 540p, 30 i/s, images clés rapprochées. L'export lit toujours l'original.
   Une à la fois, en commençant par la vidéo la plus proche de la tête de lecture. */
const queue = []; let busy = false;
const rank = m => S.P.clips.reduce((b, c) => c.media === m.id ? Math.min(b, c.start + c.dur > S.t ? Math.max(0, c.start - S.t) : 1e6 - c.start) : b, 1e9);
async function pump() {
  if (busy) return; busy = true;
  while (queue.length) {
    queue.sort((a, b) => rank(a.m) - rank(b.m)); const { m, cb, onProxy } = queue.shift(); m.wait = false; if (m.dead) continue;
    let err; for (const hw of ['no-preference', 'prefer-software']) { err = null; try { await makeProxy(m, cb, onProxy, hw); break; } catch (e) { err = e; if (m.dead) break; console.warn('proxy', hw, e); } }
    m.prog = null; if (err) m.perr = true; if (!m.dead) cb(m, true);
  }
  busy = false;
}
async function makeProxy(m, cb, onProxy, hw) {
  if (!('VideoEncoder' in window)) throw Error('encodeur');
  if (!m.vt) throw Error('décodeur');
  const fps = (await m.vt.computePacketStats(90)).averagePacketRate || 30; if (m.w * m.h * fps < 960 * 540 * 31) { m.light = true; return; } if (m.dead) return;
  const z = Math.min(1, 540 / Math.min(m.w, m.h)), w = Math.round(m.w * z / 2) * 2, h = Math.round(m.h * z / 2) * 2, vc = await MB.getFirstEncodableVideoCodec(['avc', 'vp9'], { width: w, height: h, bitrate: 2.5e6 }); if (!vc) throw Error('encodeur');
  m.prog = 0; cb(m, true); const input = new MB.Input({ source: new MB.BlobSource(m.file), formats: MB.ALL_FORMATS }), target = new MB.BufferTarget(), output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  let k = 0; const ts = thumbTimes(m), th = 100, tw = Math.max(20, Math.round(th * m.w / m.h));
  const conv = await MB.Conversion.init({ input, output, tracks: 'primary', showWarnings: false, video: { width: w, height: h, fit: 'fill', allowRotationMetadata: false, codec: vc, bitrate: 2.5e6, keyFrameInterval: .5, frameRate: Math.min(30, fps), forceTranscode: true, hardwareAcceleration: hw, process: async s => {
    while (S.exporting) await new Promise(r => setTimeout(r, 300));
    if (S.playing) for (const t0 = performance.now(); S.playing && performance.now() - t0 < (S.nap ?? 250);) await new Promise(r => setTimeout(r, 20)); // pendant la lecture : au ralenti, jamais à l'arrêt
    if (m.dead) throw Error('retiré');
    if (k < ts.length && s.timestamp >= ts[k] - .02) { const c = mk(tw, th); s.draw(c.getContext('2d'), 0, 0, tw, th); m.thumbs.push({ t: ts[k], c }); while (k < ts.length && s.timestamp >= ts[k] - .02) k++; if (k % 6 === 0) { m.rev++; cb(m); } }
    return s;
  } } });
  if (!conv.isValid || !conv.utilizedTracks.some(t => t.type === 'video') || (m.at && !conv.utilizedTracks.some(t => t.type === 'audio'))) throw Error('conversion');
  let last = 0; conv.onProgress = p => { m.prog = p; if (performance.now() - last > 600) { last = performance.now(); cb(m, true); } };
  await conv.execute(); m.prog = null; if (m.dead) return; setProxy(m, new Blob([target.buffer], { type: 'video/mp4' })); m.rev++; onProxy(m); cb(m);
}
export const setProxy = (m, b) => { m.proxy = b; m.purl = URL.createObjectURL(b); };
const urlOf = m => S.smooth && m.purl || m.url;
const thumbTimes = m => { const n = clamp(Math.ceil(m.dur / .75), 1, 90); return Array.from({ length: n }, (_, i) => Math.max(m.first || 0, Math.min(m.dur - .05, (i + .5) * m.dur / n))); };
async function run(m, cb, seen) {
  if (m.dead) return;
  if (m.kind === 'video') {
    let ts = thumbTimes(m); const th = 100, tw = Math.max(20, Math.round(th * m.w / m.h));
    const push = (t, s) => { const c = mk(tw, th); c.getContext('2d').drawImage(s, 0, 0, tw, th); m.thumbs.push({ t, c }); if (m.thumbs.length % 6 === 1) { m.rev++; cb(m); } };
    let ok = false;
    let vt = m.vt; if (m.proxy) try { vt = await new MB.Input({ source: new MB.BlobSource(m.proxy), formats: MB.ALL_FORMATS }).getPrimaryVideoTrack(); } catch (e) { }
    if (vt) try { const ps = new MB.EncodedPacketSink(vt); let near = []; for (const t of ts) { const k = await ps.getKeyPacket(t, { metadataOnly: true }); near.push(k && (m.quick || t - k.timestamp < 2.5) ? Math.max(k.timestamp, m.first || 0) : t); } if (m.quick) ts = near = [...new Set(near)].filter((t, i, a) => i % Math.ceil(a.length / 24) === 0); let i = 0; for await (const r of new MB.CanvasSink(vt, { width: tw * 2, height: th * 2, fit: 'fill', poolSize: 2 }).canvasesAtTimestamps(near)) { await idle(); if (m.dead) return; if (r) push(ts[i], r.canvas); i++; } ok = m.thumbs.length > 0; } catch (e) { m.vt = null; }
    if (!ok) { const g = seeker(m); for (const t of ts) push(t, await g(t)); g.close(); }
    m.rev++; cb(m);
  }
  seen();
  if (m.audio || m.kind === 'audio') {
    const R = 60, pk = new Float32Array(Math.ceil(m.dur * R) + 1); let mx = 0;
    const eat = (b, t0) => { const d = b.getChannelData(0), r = b.sampleRate, st = 2; for (let i = 0; i < d.length; i += st) { const k = Math.floor((t0 + i / r) * R), v = Math.abs(d[i]); if (k >= 0 && k < pk.length && v > pk[k]) { pk[k] = v; if (v > mx) mx = v; } } };
    try {
      if (m.at) { let n = 0; for await (const w of new MB.AudioBufferSink(m.at).buffers()) { if (S.exporting || S.playing) await idle(); if (m.dead) return; eat(w.buffer, w.timestamp); if (++n % 1500 === 0) { m.peaks = pk; m.pmax = mx; m.rev++; cb(m); } } }
      else eat(await decodeAll(m), 0);
    } catch (e) { if (!m.at) m.audio = m.kind === 'audio'; }
    m.peaks = pk; m.pmax = mx; m.rev++; cb(m);
  }
}
const idle = async () => { while (S.exporting || S.playing) await new Promise(r => setTimeout(r, 300)); };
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
  const url = urlOf(m); if (r && r.url !== url && !S.playing) { drop(c.id); r = null; }
  if (!r) {
    const e = document.createElement(m.kind === 'video' ? 'video' : 'audio'); e.preload = 'auto'; e.playsInline = true; e.muted = true; e.src = url;
    r = { e, url, mid: m.id }; const d = () => { S.dirty = true; if (r.want != null && !S.playing && Math.abs(e.currentTime - r.want) > .004) { const w = r.want; r.want = null; e.currentTime = w; } };
    e.addEventListener('seeked', d); e.addEventListener('loadeddata', d); pool.set(c.id, r);
  }
  r.used = performance.now(); return r;
}
export function drop(id) { const r = pool.get(id); if (!r) return; r.e.pause(); r.node?.disconnect(); r.gain?.disconnect(); r.e.removeAttribute('src'); r.e.load(); pool.delete(id); }
export function wire(r) { if (r.node || !A.ctx) return; try { r.node = A.ctx.createMediaElementSource(r.e); r.gain = A.ctx.createGain(); r.gain.gain.value = 0; r.node.connect(r.gain).connect(A.master); r.e.muted = false; } catch (e) { console.warn(e); } }
export function seek(r, t) { t += .001; if (r.at === t) return; r.at = t; if (r.e.seeking || r.e.readyState < 1) { r.want = t; if (r.e.readyState < 1) { try { r.e.currentTime = t; } catch (e) { } } } else { r.want = null; r.e.currentTime = t; } }
export function evict(keep) { if (pool.size <= 12) return; [...pool].filter(([id]) => !keep.has(id)).sort((a, b) => a[1].used - b[1].used).slice(0, pool.size - 12).forEach(([id]) => drop(id)); }
