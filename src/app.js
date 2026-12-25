import { $, el, ic, S, EPS, clamp, uid, mk, toast, fmtT, fmtSize, newProject, CLIP0, TEXT0, LOOK0, end, q, clipById, trackById, total, mediaOf, isAV, touch, clipsOn, neighbors, trDur, srcMax, srcTime, trackActive, gainAt, TRANS, modOf, withMod, FX, TANIM, geom, textLayout, srcSize, layersAt, renderFrame, drawLayer } from './core.js';
import { makeMedia, setProxy, seeker, analyse, thumbAt, A, WK, audioCtx, pool, player, drop, seek, warm, unlock, evict } from './media.js';
import { exportVideo, exportWav, sound, wavBlob, outSize, bitrateOf } from './export.js';
const mobile = matchMedia('(max-width:899px),(max-height:500px) and (max-width:1000px)');
const FONTS = ['Archivo Variable', 'Anton', 'Bebas Neue', 'DM Serif Display', 'Cinzel', 'Caveat', 'Courier Prime'];
const els = new Map();
const cv = $('#cv'), g = cv.getContext('2d', { alpha: false });
const sel1 = () => S.sel.size ? clipById([...S.sel][0]) : null;
const selAll = () => [...S.sel].map(clipById).filter(Boolean);
const KC = { video: '--vid', audio: '--aud', text: '--txt', image: '--img', color: '--img' };
const nameOf = c => c.kind === 'text' ? c.text.replace(/\n/g, ' ') : c.kind === 'color' ? 'Fond' : mediaOf(c)?.name || 'Média manquant';

/* ---------- historique et sauvegarde ---------- */
const H = { a: [], i: -1 };
function commit() { const s = JSON.stringify(S.P); if (s === H.a[H.i]) return; H.a.length = H.i + 1; H.a.push(s); if (H.a.length > 120) H.a.shift(); H.i = H.a.length - 1; saveSoon(); tools(); if (S.playing) { sound.start(A.ctx, A.master, S.t); wait = performance.now(); } }
function travel(d) { if (H.i + d < 0 || H.i + d >= H.a.length) return; H.i += d; S.P = JSON.parse(H.a[H.i]); S.sel.forEach(i => clipById(i) || S.sel.delete(i)); refresh(); saveSoon(); }
const edit = f => { f(); refresh(); commit(); };
let db; const DB = () => db ||= new Promise((ok, no) => { const r = indexedDB.open('raccord', 1); r.onupgradeneeded = () => { r.result.createObjectStore('media'); r.result.createObjectStore('kv'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (s, mode, f) => { const d = await DB(); return new Promise((ok, no) => { const t = d.transaction(s, mode), r = f(t.objectStore(s)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
let saveT; const status = s => $('#saved').textContent = s;
function saveSoon() { clearTimeout(saveT); status('Modifié'); saveT = setTimeout(async () => { try { await tx('kv', 'readwrite', s => s.put(JSON.stringify(S.P), 'project')); status('Enregistré'); } catch (e) { status('Non enregistré'); } }, 500); }
const storeMedia = m => tx('media', 'readwrite', s => s.put({ id: m.id, name: m.name, kind: m.kind, file: m.file }, m.id)).catch(() => toast("Espace insuffisant : ce média ne sera pas gardé après fermeture. Enregistre un fichier projet."));
async function restore() {
  try {
    const p = await tx('kv', 'readonly', s => s.get('project')); if (!p) return;
    const ms = await tx('media', 'readonly', s => s.getAll()); S.P = JSON.parse(p);
    for (const r of ms) try { await addMedia(await makeMedia(r.file, r)); } catch (e) { console.warn(e); }
  } catch (e) { status(''); }
}
async function addMedia(m) {
  S.media.set(m.id, m); if (m.kind === 'video') try { const b = await tx('kv', 'readonly', s => s.get('proxy:' + m.id)); if (b) setProxy(m, b); } catch (e) { }
  analyse(m, (x, light) => { renderLibSoon(); quality(); if (!light) { drawClipsSoon(); S.dirty = true; } }, x => { tx('kv', 'readwrite', s => s.put(x.proxy, 'proxy:' + x.id)).catch(() => { }); if (!S.playing) { syncEls(false); S.dirty = true; } });
}
const dropProxy = id => tx('kv', 'readwrite', s => s.delete('proxy:' + id)).catch(() => { });
const prep = m => m && S.smooth && (m.wait || m.prog != null) ? m.wait ? 'en attente' : Math.floor(m.prog * 100) + ' %' : '';
function quality() { els.forEach((e, id) => { const c = clipById(id); if (c?.kind === 'video') { const t = prep(mediaOf(c)); if (e._p !== t) { e._p = t; e.children[1].textContent = labelOf(c); } } }); qualityBtn(); }
const labelOf = c => { const t = c.kind === 'video' && prep(mediaOf(c)); return (t ? `Préparation ${t}, ` : '') + (c.speed !== 1 ? `${String(Math.round(c.speed * 100) / 100).replace('.', ',')}× ` : '') + nameOf(c); };
function qualityBtn() { const b = $('#bQual'), all = [...S.media.values()].filter(m => m.kind === 'video' && !m.light), n = all.filter(m => m.wait || m.prog != null), p = n.length ? all.reduce((a, m) => a + (m.wait ? 0 : m.prog ?? 1), 0) / all.length : null; b.textContent = !S.smooth ? 'Net' : p != null ? `Fluide ${Math.floor(p * 100)} %` : 'Fluide'; b.title = !S.smooth ? 'Aperçu dans la qualité d’origine. Clique pour un aperçu fluide.' : p != null ? 'Préparation d’une version légère pour l’aperçu. L’export garde la qualité d’origine.' : 'Aperçu allégé, export en qualité d’origine. Clique pour voir la qualité d’origine.'; }

/* ---------- import ---------- */
async function importFiles(files) {
  const out = []; if (!files.length) return out; toast(files.length > 1 ? `Import de ${files.length} fichiers…` : 'Import…', 20000);
  const bad = [];
  for (const f of files) try { const m = await makeMedia(f); await addMedia(m); storeMedia(m); out.push(m); } catch (e) { console.warn(e); bad.push(f.name); }
  if (bad.length) toast(`Illisible dans ce navigateur : ${bad.join(', ')}. Convertis en MP4 (H.264).`, 6000); else toast(out.length > 1 ? `${out.length} médias importés` : 'Média importé');
  navigator.storage?.persist?.(); renderLib(); return out;
}
async function importAndPlace(files) { const first = !S.P.clips.length, ms = await importFiles(files); if (first && ms.length) edit(() => { ms.forEach(m => append(m)); S.sel.clear(); }), fit(), mobile.matches && (go(0), tips()); return ms; }
function autoFormat(m) {
  if (S.P.touched || S.P.clips.length || !m.w) return; const r = m.w / m.h, f = FORMATS.reduce((a, b) => Math.abs(Math.log(b[1] / b[2] / r)) < Math.abs(Math.log(a[1] / a[2] / r)) ? b : a);
  S.P.w = f[1]; S.P.h = f[2];
}
const FORMATS = [['16:9', 1920, 1080, 'YouTube, écran'], ['9:16', 1080, 1920, 'TikTok, Reels, Shorts'], ['1:1', 1080, 1080, 'Carré'], ['4:5', 1080, 1350, 'Fil Instagram'], ['21:9', 2520, 1080, 'Cinéma']];
const mkClip = (kind, x) => ({ ...CLIP0, id: uid(), kind, ...x });
const fromMedia = m => mkClip(m.kind, { media: m.id, dur: Math.max(1 / S.P.fps, m.kind === 'image' ? 4 : Math.floor(m.dur * S.P.fps + 1e-6) / S.P.fps) });
const mainV = () => S.P.tracks.filter(t => t.type === 'v').at(-1), firstA = () => S.P.tracks.find(t => t.type === 'a');
function append(m) { autoFormat(m); const c = fromMedia(m), tr = m.kind === 'audio' ? firstA() : mainV(); const l = clipsOn(tr.id).at(-1); c.track = tr.id; c.start = l ? end(l) : 0; S.P.clips.push(c); touch(); S.sel = new Set([c.id]); return c; }
function freeTrack(type, s, d) {
  const ts = S.P.tracks.filter(t => t.type === type && !t.lock), free = t => !clipsOn(t.id).some(c => c.start < s + d - EPS && end(c) > s + EPS);
  let t = type === 'v' ? ts.slice(0, -1).reverse().find(free) : ts.find(free); if (!t) t = newTrack(type); return t;
}
function newTrack(type) { const t = { id: uid(), type }; if (type === 'v') S.P.tracks.unshift(t); else S.P.tracks.push(t); touch(); return t; }
function addOver(c) { c.start = q(S.t); c.track = freeTrack(c.kind === 'audio' ? 'a' : 'v', c.start, c.dur).id; S.P.clips.push(c); touch(); S.sel = new Set([c.id]); }
/* pose avec insertion : rien n'est écrasé, la suite est poussée */
function place(c, tid, at) {
  c.track = tid; at = Math.max(0, q(at)); const o = S.P.clips.filter(x => x !== c && x.track === tid && !x._float).sort((a, b) => a.start - b.start);
  const hit = o.find(x => x.start < at + c.dur - EPS && end(x) > at + EPS);
  if (hit && at >= hit.start - EPS) at = at < hit.start + hit.dur / 2 ? hit.start : end(hit);
  c.start = at; const nx = o.filter(x => x.start >= at - EPS); if (nx.length) { const need = at + c.dur - nx[0].start; if (need > EPS) nx.forEach(x => x.start = q(x.start + need)); }
}

/* ---------- actions ---------- */
function splitAt(c, t) {
  t = q(t); if (t <= c.start + EPS || t >= end(c) - EPS) return null; const n = { ...c, id: uid(), start: t, dur: end(c) - t, tr: null, fadeIn: 0 };
  if (isAV(c)) n.in = c.in + (t - c.start) * c.speed; if (c.kind === 'text') { n.animIn = 'none'; c.animOut = 'none'; }
  c.dur = t - c.start; c.fadeOut = 0; if (c.tr) c.tr.dur = Math.min(c.tr.dur, c.dur); S.P.clips.push(n); touch(); return n;
}
const locked = c => trackById(c.track)?.lock;
const act = {
  split() {
    let l = selAll().filter(c => !locked(c) && S.t > c.start + EPS && S.t < end(c) - EPS);
    if (!l.length) l = S.P.clips.filter(c => !locked(c) && S.t > c.start + EPS && S.t < end(c) - EPS);
    if (!S.sel.size && l.length > 1) { const m = l.filter(c => c.track === mainV().id); l = m.length ? m : l.slice(0, 1); }
    if (!l.length) return toast('Place la tête de lecture sur un clip pour le couper'); edit(() => { const n = l.map(c => splitAt(c, S.t)); S.sel = new Set(n.map(c => c.id)); });
  },
  trimL() { trimTo(-1); }, trimR() { trimTo(1); },
  del(e, ripple = S.ripple) {
    const l = selAll().filter(c => !locked(c)); if (!l.length) return;
    edit(() => { l.sort((a, b) => b.start - a.start).forEach(c => { S.P.clips.splice(S.P.clips.indexOf(c), 1); drop(c.id); if (ripple) S.P.clips.forEach(x => { if (x.track === c.track && x.start >= end(c) - EPS) x.start = q(x.start - c.dur); }); touch(); }); S.sel.clear(); });
  },
  dup() { const l = selAll(); if (!l.length) return; edit(() => { const n = l.map(c => ({ ...structuredClone(c), id: uid(), tr: null })); l.forEach((c, i) => { S.P.clips.push(n[i]); touch(); place(n[i], c.track, end(c)); touch(); }); S.sel = new Set(n.map(c => c.id)); }); },
  copy() { const l = selAll(); if (l.length) { S.clip = JSON.stringify(l); toast(l.length > 1 ? `${l.length} clips copiés` : 'Clip copié'); } },
  paste() { if (!S.clip) return; const l = JSON.parse(S.clip), t0 = Math.min(...l.map(c => c.start)); edit(() => { S.sel.clear(); for (const c of l) { const at = q(S.t + c.start - t0); c.id = uid(); let tr = trackById(c.track); if (!tr || tr.lock) tr = freeTrack(c.kind === 'audio' ? 'a' : 'v', at, c.dur); S.P.clips.push(c); touch(); place(c, tr.id, at); touch(); S.sel.add(c.id); } }); },
  detach() {
    const l = selAll().filter(c => c.kind === 'video' && mediaOf(c)?.audio && !c.mute); if (!l.length) return toast('Sélectionne une vidéo qui a du son');
    edit(() => l.forEach(c => { const a = { ...structuredClone(c), id: uid(), kind: 'audio', track: freeTrack('a', c.start, c.dur).id }; c.mute = true; S.P.clips.push(a); touch(); }));
  },
  async freeze() {
    if (S.playing) pause();
    const c = selAll().find(c => c.kind === 'video' && S.t >= c.start - EPS && S.t < end(c)) || layersAt(S.t).map(l => l.c).reverse().find(c => c.kind === 'video'); if (!c) return toast('Place la tête de lecture sur une vidéo');
    const m = mediaOf(c), sk = seeker(m), k = mk(m.w, m.h); k.getContext('2d').drawImage(await sk(srcTime(c, S.t)), 0, 0); sk.close();
    const b = await new Promise(o => k.toBlob(o, 'image/jpeg', .95)), n = await makeMedia(new File([b], 'Arrêt ' + m.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })); await addMedia(n); storeMedia(n);
    edit(() => { const f = { ...structuredClone(c), id: uid(), kind: 'image', media: n.id, dur: 2, in: 0, speed: 1, tr: null, fadeIn: 0, fadeOut: 0 }, at = q(S.t); splitAt(c, at); S.P.clips.push(f); touch(); place(f, c.track, at); touch(); S.sel = new Set([f.id]); }); renderLib();
  },
  marker() { edit(() => { const t = q(S.t), i = S.P.markers.findIndex(m => Math.abs(m - t) < EPS); i < 0 ? S.P.markers.push(t) : S.P.markers.splice(i, 1); }); },
  gaps() { edit(() => { const ids = new Set(selAll().map(c => c.track)); if (!ids.size) ids.add(mainV().id); ids.forEach(id => { let t = 0; clipsOn(id).forEach(c => { c.start = q(t); t += c.dur; }); }); }); },
  all() { S.sel = new Set(S.P.clips.map(c => c.id)); refresh(); }
};
function trimTo(side) {
  let l = selAll().filter(c => S.t > c.start + EPS && S.t < end(c) - EPS); if (!l.length) l = layersAt(S.t).map(x => x.c).filter(c => S.t > c.start + EPS).slice(0, 1); l = l.filter(c => !locked(c)); if (!l.length) return toast('Place la tête de lecture sur un clip');
  const t = q(S.t); let jump = null;
  edit(() => l.forEach(c => { const e = end(c), d = side < 0 ? t - c.start : e - t; if (side < 0) { if (isAV(c)) c.in += d * c.speed; c.dur -= d; if (S.ripple) jump = c.start; else c.start = t; } else c.dur -= d; if (S.ripple) S.P.clips.forEach(x => { if (x !== c && x.track === c.track && x.start >= e - EPS) x.start = q(x.start - d); }); touch(); }));
  if (jump != null) go(jump);
}

/* ---------- lecture ---------- */
let lag = 16, lagT = 0, lagD = 0, lagE = null, clock = 0, wait = 0, drawn = -1;
function go(t) { S.t = clamp(t, 0, Math.max(total(), S.scrubFree || 0)); clock = performance.now(); S.dirty = true; syncEls(false); head(); }
function play() { if (!S.P.clips.length || S.exporting) return; audioCtx(); if (S.t >= total() - .02) S.t = 0; { const w = S.P.clips.find(c => c.kind === 'video' && end(c) > S.t && prep(mediaOf(c))); if (w && !S.warned) { S.warned = true; toast(`« ${nameOf(w)} » se prépare encore, elle peut saccader en attendant`, 4500); } }
  S.playing = true; sizeView(); clock = wait = performance.now(); drawn = -1; sound.start(A.ctx, A.master, S.t); syncEls(true); $('#bPlay').innerHTML = ic('pause'); }
function pause() { S.playing = false; sound.stop(); sizeView(); S.t = Math.min(q(S.t), total()); $('#bPlay').innerHTML = ic('play'); syncEls(false); S.dirty = true; head(); }
const toggle = () => S.playing ? pause() : play();
const joined = c => { const p = neighbors(c)[0]; return p && !trDur(c) && p.media === c.media && p.speed === c.speed && Math.abs(end(p) - c.start) < EPS * 5 && Math.abs(p.in + p.dur * p.speed - c.in) < .02 ? p : null; };
function syncEls(playing) {
  const t = S.t, need = new Map(), run = playing && sound.c0 != null, now = performance.now(); let ready = true;
  for (const tr of S.P.tracks) if (tr.type === 'v' && !tr.hide) for (const l of trackActive(tr, t)) if (l.c.kind === 'video' && mediaOf(l.c)) need.set(l.c.id, l.c);
  if (playing) for (const [id, c] of need) { // coupe sans raccord : on garde le même lecteur, sans saut
    const p = joined(c); if (p && !need.has(p.id) && pool.has(p.id)) { drop(id); pool.set(id, pool.get(p.id)); pool.delete(p.id); }
  }
  for (const [id, c] of need) {
    const r = player(c); if (!r) continue; const e = r.e, w = srcTime(c, t), sp = c.speed;
    if (!playing) { r.live = false; e.paused || e.pause(); seek(r, w); continue; }
    const past = w >= mediaOf(c).dur - .06, d = e.currentTime - w; r.at = null;
    if (e.readyState < 2 || e.seeking) ready = false;
    if (past) { e.paused || e.pause(); continue; }
    if (e.paused) {
      if (!run && e.readyState >= 2) continue; // prêt, on attend le départ
      if (now - (r.tried || 0) < 250) continue; r.tried = now; r.live = true; r.want = null;
      if (run && e.readyState >= 1 && !e.seeking && Math.abs(d) > .35) e.currentTime = w;
      e.playbackRate = clamp(sp, .07, 15); e.play().catch(x => { if (x.name === 'NotAllowedError' && S.playing && !r.s.ok) { pause(); toast('Touche encore Lecture'); } });
    } else if (run && !e.seeking && e.readyState >= 2) { // calage doux sur le son, saut seulement en cas de gros retard
      r.live = true; if (Math.abs(d) > .6 && now - (r.jump || 0) > 1500) { r.jump = now; e.currentTime = w + .08 * sp; }
      else { const k = clamp(sp * (Math.abs(d) > .07 ? 1 - clamp(d, -.4, .4) * .9 : Math.abs(d) < .025 ? 1 : e.playbackRate / sp), .07, 15); if (Math.abs(e.playbackRate - k) > .02) e.playbackRate = k; }
    }
  }
  for (const c of S.P.clips) if (c.kind === 'video' && !need.has(c.id) && c.start > t && c.start < t + 4 && !trackById(c.track)?.hide && !(playing && joined(c))) {
    const r = player(c); if (!r) continue; need.set(c.id, c); const soon = run && c.start - t < .09;
    if (soon) { if (!r.live) { r.live = true; r.tried = now; r.want = null; r.e.playbackRate = clamp(c.speed, .07, 15); r.e.play().catch(() => { }); } }
    else if (playing && WK && r.want == null && r.at != null && !r.warm && c.start - t > .5) warm(r, c.in); else if (!r.warm || r.e.paused) { r.live = false; r.e.paused || r.e.pause(); seek(r, c.in); }
  }
  for (const [id, r] of pool) if (!need.has(id)) { r.live = false; r.e.paused || r.e.pause(); }
  evict(need); return ready;
}
const srcOf = (c, t) => { const r = pool.get(c.id); if (r && r.e.readyState >= 2 && r.e.videoWidth && !(r.e.seeking && !r.shown)) { r.shown = true; return r.e; } const m = mediaOf(c); return m && thumbAt(m, srcTime(c, t)); };
function loop() {
  requestAnimationFrame(loop); if (S.exporting) return;
  if (S.playing) {
    const n = performance.now(), dt = Math.min(.25, (n - clock) / 1000), live = A.ctx.state === 'running'; clock = n;
    if (sound.c0 == null) { const ok = syncEls(true); if ((sound.first && ok) || n - wait > (sound.first || sound.failed ? 1500 : 4000)) sound.go(); }
    else {
      const lat = Math.min(.3, A.ctx.outputLatency || 0), a = sound.now() - lat, k = S.t + dt; // l'horloge du son, lissée
      S.t = !live ? k : Math.abs(a - k) > .12 ? Math.max(sound.t, a) : k + (a - k) * .1; syncEls(true);
      lag = lag * .92 + dt * 80;
      if (n - lagT > 600) { const r = [...pool.values()].find(r => !r.e.paused), v = r?.e.getVideoPlaybackQuality?.(), f = v ? v.droppedVideoFrames : 0, bad = lag > 40 || (lagE === r?.e && f - lagD > 3); lagE = r?.e; lagD = f; lagT = n; S.nap = bad ? 400 : Math.max(20, (S.nap ?? 250) * .6); }
    }
    if (S.playing && S.t >= total()) { S.t = total(); pause(); go(total()); } const fn = Math.floor(S.t * S.P.fps + .01); if (fn !== drawn) { drawn = fn; S.dirty = true; head(true); }
  }
  if (S.dirty) { S.dirty = false; const T = total(), t = T && S.t >= T - EPS ? Math.max(0, T - .5 / S.P.fps) : S.t; renderFrame(g, t, cv.width, cv.height, srcOf); if (!S.playing) overlay(); }
  vu();
}
const vg = $('#vu').getContext('2d'), buf = new Float32Array(1024), lv = [0, 0];
function vu() { vg.clearRect(0, 0, 120, 12); for (let i = 0; i < 2; i++) { let p = 0; if (A.an && S.playing) { A.an[i].getFloatTimeDomainData(buf); for (const v of buf) p = Math.max(p, Math.abs(v)); } lv[i] = Math.max(p, lv[i] * .92); const w = 120 * clamp(1 + Math.log10(Math.max(lv[i], 1e-3)) / 2.2, 0, 1); vg.fillStyle = '#354041'; vg.fillRect(0, i * 7, 120, 5); vg.fillStyle = lv[i] > .98 ? '#ff7a6b' : '#7ecb9b'; if (lv[i] > .006) vg.fillRect(0, i * 7, w, 5); } }
function sizeView() {
  const v = $('#view'), r = S.P.w / S.P.h, b = v.getBoundingClientRect(); if (!b.width || !b.height) return; const w = Math.min(b.width, b.height * r), h = w / r, d = Math.min(devicePixelRatio || 1, 2);
  cv.style.width = w + 'px'; cv.style.height = h + 'px'; const W = Math.round(Math.min(w * d, S.playing ? 1280 : 1920)); if (cv.width !== W || cv.height !== Math.round(W / r)) { cv.width = W; cv.height = Math.round(W / r); } S.dirty = true;
}
new ResizeObserver(sizeView).observe($('#view'));

/* ---------- cadre de manipulation ---------- */
const box = $('#box'); // un doigt déplace, deux doigts redimensionnent et tournent
function selGeom() {
  const c = S.sel.size === 1 && sel1(); if (!c || c.kind === 'audio' || S.playing || S.t < c.start - EPS || S.t > end(c) + EPS || trackById(c.track)?.hide || locked(c)) return null;
  const m = mediaOf(c); if (!m && c.kind !== 'text' && c.kind !== 'color') return null; const k = cv.clientWidth, h = cv.clientHeight; return { c, ...geom(g, c, m?.w || 160, m?.h || 90, k, h), W: k, H: h };
}
function overlay() {
  const G = selGeom(); box.hidden = !G; if (!G) return; const o = cv.offsetLeft, p = cv.offsetTop;
  box.style.cssText = `width:${G.w}px;height:${G.h}px;left:${o + G.cx - G.w / 2}px;top:${p + G.cy - G.h / 2}px;transform:rotate(${G.c.rot}deg)`;
}
function drag(e, move, up) {
  const x0 = e.clientX, y0 = e.clientY; let on = false; const id = e.pointerId;
  const m = v => { if (v.pointerId !== id) return; if (!on && Math.hypot(v.clientX - x0, v.clientY - y0) < 4) return; on = true; v.preventDefault(); move(v, v.clientX - x0, v.clientY - y0); };
  const u = v => { if (v.pointerId !== id) return; removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); up && up(v, on); };
  addEventListener('pointermove', m); addEventListener('pointerup', u); addEventListener('pointercancel', u);
}
function guides(x, y) { const a = $('#gx'), b = $('#gy'); a.style.cssText = x ? `display:block;left:${cv.offsetLeft + cv.clientWidth / 2}px;top:${cv.offsetTop}px;height:${cv.clientHeight}px` : ''; b.style.cssText = y ? `display:block;top:${cv.offsetTop + cv.clientHeight / 2}px;left:${cv.offsetLeft}px;width:${cv.clientWidth}px` : ''; }
box.addEventListener('pointerdown', e => {
  const G = selGeom(); if (!G) return; e.preventDefault(); const c = G.c, h = e.target.dataset.h, o = { x: c.x, y: c.y, scale: c.scale, rot: c.rot }, r = cv.getBoundingClientRect(), cx = r.left + G.cx, cy = r.top + G.cy, d0 = Math.hypot(e.clientX - cx, e.clientY - cy), a0 = Math.atan2(e.clientY - cy, e.clientX - cx);
  drag(e, (v, dx, dy) => {
    if (S._pin) return; if (!h) { let x = o.x + dx / G.W, y = o.y + dy / G.H; const sx = Math.abs(x * G.W) < 7, sy = Math.abs(y * G.H) < 7; if (sx) x = 0; if (sy) y = 0; c.x = x; c.y = y; guides(sx, sy); }
    else if (h === 'rot') { let a = o.rot + (Math.atan2(v.clientY - cy, v.clientX - cx) - a0) * 180 / Math.PI; a = ((a + 180) % 360 + 360) % 360 - 180; const s = Math.round(a / 45) * 45; c.rot = Math.round((Math.abs(a - s) < 4 ? s : a) * 10) / 10; }
    else c.scale = clamp(o.scale * Math.hypot(v.clientX - cx, v.clientY - cy) / d0, .05, 8);
    S.dirty = true;
  }, (v, on) => { guides(); if (on) { commit(); inspector(); } });
});
box.addEventListener('dblclick', () => { if (sel1()?.kind === 'text') { sheet('insp'); $('#insp textarea')?.select(); } });
cv.addEventListener('pointerdown', e => {
  if (S.playing) return pause(); const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const hit = layersAt(S.t).reverse().find(({ c }) => { if (locked(c)) return false; const m = mediaOf(c), G = geom(g, c, m?.w || 160, m?.h || 90, r.width, r.height), a = -c.rot * Math.PI / 180, dx = x - G.cx, dy = y - G.cy; return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) < G.w / 2 && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) < G.h / 2; });
  S.sel = new Set(hit ? [hit.c.id] : []); refresh(); if (hit) { overlay(); box.dispatchEvent(new PointerEvent('pointerdown', { clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, cancelable: true })); }
});

/* ---------- timeline ---------- */
const sc = $('#scroll'), rows = $('#rows'), ruler = $('#ruler'), HEAD = () => mobile.matches ? 46 : 136, trH = t => t.type === 'v' ? (mobile.matches ? 74 : 66) : (mobile.matches ? 50 : 52);
const viewW = () => sc.clientWidth - HEAD(), PAD = () => mobile.matches ? Math.round(viewW() / 2) : 0, sx = () => sc.scrollLeft - PAD();
let setSL = -1; const scrollTo2 = x => { sc.scrollLeft = Math.max(0, x); setSL = sc.scrollLeft; };
const laneW = () => mobile.matches ? PAD() * 2 + total() * S.pps : Math.max(viewW(), total() * S.pps + viewW() * .6);
function timeline() {
  rows.textContent = ''; let nv = S.P.tracks.filter(t => t.type === 'v').length, na = 0; const seen = new Set();
  for (const t of S.P.tracks) {
    const v = t.type === 'v', nm = v ? 'V' + nv-- : 'A' + ++na, lane = el('div', { className: 'lane' }); lane.dataset.t = t.id;
    const tg = (k, on, off, a, b, cl) => el('button', { className: 'ib ' + (t[k] ? cl : ''), title: t[k] ? b : a, html: ic(t[k] ? off : on), onclick: () => edit(() => { t[k] = !t[k]; }) });
    const hd = el('div', { className: 'hd' }, el('b', { onclick: e => mobile.matches && trackMenu(t, nm, e.clientX, e.clientY) }, nm, mobile.matches && (t.hide || t.mute || t.lock) ? el('i', { html: ic(t.lock ? 'lock' : t.hide ? 'eye-off' : 'volume-x') }) : null), v && tg('hide', 'eye', 'eye-off', 'Masquer la piste', 'Afficher la piste', 'off'), tg('mute', 'volume-2', 'volume-x', 'Couper le son de la piste', 'Remettre le son', 'off'));
    const lk = tg('lock', 'lock-open', 'lock', 'Verrouiller', 'Déverrouiller', 'lk'); lk.classList.add('lockb'); hd.append(lk);
    if (!clipsOn(t.id).length && S.P.tracks.filter(x => x.type === t.type).length > 1) { const b = el('button', { className: 'ib delb', title: 'Supprimer la piste vide', html: ic('x'), onclick: () => edit(() => { S.P.tracks.splice(S.P.tracks.indexOf(t), 1); }) }); hd.append(b); }
    for (const c of clipsOn(t.id)) { seen.add(c.id); lane.append(clipEl(c)); if (c.tr) { const d = trDur(c); lane.append(el('div', { className: 'splice', 'data-s': c.id, title: TRANS[c.tr.type][0], onpointerdown: e => { e.stopPropagation(); S.sel = new Set([c.id]); S.tab = 'trans'; refresh(); } })); } }
    if (v && mobile.matches && !S.sel.size) clipsOn(t.id).forEach((c, i, a) => { if (i && Math.abs(end(a[i - 1]) - c.start) < .02) lane.append(el('button', { className: 'cutb' + (c.tr ? ' on' : ''), 'data-s': c.id, title: 'Transition', html: ic('blend'), onclick: () => { S.sel = new Set([c.id]); tab = 'trans'; refresh(); openSheet('lib'); } })); });
    rows.append(el('div', { className: `trk ${t.type}${!clipsOn(t.id).length && t !== mainV() ? ' vide' : ''}${t.hide || (!v && t.mute) ? ' dimd' : ''}${t.lock ? ' lock' : ''}`, style: `--h:${trH(t)}px` }, hd, lane));
  }
  for (const id of els.keys()) if (!seen.has(id)) els.delete(id);
  layout();
}
function clipEl(c) {
  let e = els.get(c.id);
  if (!e) {
    e = el('div', { className: 'clip' }, el('canvas'), el('div', { className: 'lb' }), el('div', { className: 'hl' }), el('div', { className: 'hr2' }), el('div', { className: 'fd', title: 'Fondu d’entrée' }), el('div', { className: 'fd', title: 'Fondu de sortie' }));
    e.dataset.c = c.id; els.set(c.id, e);
  }
  e.style.setProperty('--c', `var(${KC[c.kind]})`); e.classList.toggle('sel', S.sel.has(c.id)); e.children[1].textContent = labelOf(c); return e;
}
function layout() {
  const L = laneW(); $('#inner').style.width = HEAD() + L + 'px'; $('#tl').style.setProperty('--pad', PAD() + 'px');
  for (const n of rows.querySelectorAll('.splice')) { const c = clipById(n.dataset.s); if (c) { n.style.left = c.start * S.pps + 'px'; n.style.width = Math.max(8, trDur(c) * S.pps) + 'px'; } }
  for (const n of rows.querySelectorAll('.cutb')) { const c = clipById(n.dataset.s); if (c) n.style.left = c.start * S.pps + 'px'; }
  { const r = rows.querySelector(`[data-t="${mainV()?.id}"]`)?.parentNode; $('#bPlus').hidden = !mobile.matches || !S.P.clips.length || S.sel.size > 0; if (r) $('#bPlus').style.top = sc.offsetTop + r.offsetTop + trH(mainV()) / 2 - 22 - sc.scrollTop + 'px'; }
  for (const c of S.P.clips) { const e = els.get(c.id); if (!e) continue; const w = Math.max(3, c.dur * S.pps - 1); e.style.left = c.start * S.pps + 'px'; e.style.width = w + 'px'; e.children[4].style.left = clamp(c.fadeIn * S.pps - 6, 10, w - 20) + 'px'; e.children[5].style.left = clamp(w - c.fadeOut * S.pps - 6, 10, w - 22) + 'px'; e.children[4].style.visibility = e.children[5].style.visibility = w < 50 || c.kind === 'text' ? 'hidden' : ''; }
  drawRuler(); drawClips(); head();
}
let dcq = 0; const drawClipsSoon = () => { if (!dcq) dcq = requestAnimationFrame(() => { dcq = 0; drawClips(true); }); };
function drawClips(force) { const x0 = sx(), vw = viewW(), dp = Math.min(devicePixelRatio || 1, 2); for (const c of S.P.clips) { const e = els.get(c.id); if (e) drawClip(c, e, x0, vw, dp, force); } }
function drawClip(c, e, x0, vw, dp, force) {
  const k = e.children[0], cl = c.start * S.pps, w = Math.max(3, c.dur * S.pps), a = clamp(x0 - cl - 60, 0, w), b = clamp(x0 + vw - cl + 60, 0, w); if (b - a < 1) { k.width = 1; e._s = ''; return; }
  const h = trH(trackById(c.track)) - 7, m = mediaOf(c), sig = [a, b, h, c.in, c.speed, c.fadeIn, c.fadeOut, c.dur, c.vol, c.mute, c.color, c.color2, m?.rev, S.pps].join(); if (!force && e._s === sig) return; e._s = sig;
  k.width = Math.round((b - a) * dp); k.height = h * dp; k.style.left = a + 'px'; k.style.width = b - a + 'px'; const x = k.getContext('2d'); x.scale(dp, dp); x.translate(-a, 0); const top = 17;
  const wave = (y, hh, col) => { if (!m?.peaks) return; x.fillStyle = col; const mx = Math.max(.15, m.pmax), st = 2; for (let p = Math.floor(a / st) * st; p < b; p += st) { const s0 = (c.in + p / S.pps * c.speed) * 60, s1 = Math.max(s0 + 1, (c.in + (p + st) / S.pps * c.speed) * 60); let v = 0; for (let i = Math.floor(s0); i < s1; i += Math.max(1, Math.floor((s1 - s0) / 8))) v = Math.max(v, m.peaks[i] || 0); const z = Math.max(1, Math.min(1, v / mx * (c.mute ? 0 : Math.min(1.4, Math.sqrt(c.vol)))) * hh); x.fillRect(p, y + (hh - z), 1.4, z); } };
  if ((c.kind === 'video' || c.kind === 'image') && m?.thumbs.length) { const hh = h - top, tw = Math.max(18, hh * (m.w / m.h || 1.7)); for (let i = Math.floor(a / tw); i * tw < b; i++) { const th = thumbAt(m, c.in + (i + .5) * tw / S.pps * c.speed); if (th) x.drawImage(th, i * tw, top, tw, hh); } if (m.audio && !c.mute) { x.fillStyle = '#1319'; x.fillRect(a, h - 15, b - a, 15); wave(h - 14, 13, '#d9efe0'); } }
  if (c.kind === 'audio') wave(top + 2, h - top - 5, '#a6e3bd');
  if (c.kind === 'color') { const gr = x.createLinearGradient(0, top, 0, h); gr.addColorStop(0, c.color); gr.addColorStop(1, c.color2 || c.color); x.fillStyle = gr; x.fillRect(a, top, b - a, h - top); }
  if (c.kind === 'text') { x.fillStyle = '#ffd9d0'; x.font = `22px "${c.font}"`; x.textBaseline = 'middle'; x.fillText(c.text.replace(/\n/g, ' '), 9, top + (h - top) / 2 + 1, Math.max(10, w - 18)); }
  x.fillStyle = '#1013149c'; x.strokeStyle = '#fff'; x.lineWidth = 1;
  if (c.fadeIn) { const f = c.fadeIn * S.pps; x.beginPath(); x.moveTo(0, top); x.lineTo(f, top); x.lineTo(0, h); x.fill(); x.beginPath(); x.moveTo(0, h); x.lineTo(f, top); x.stroke(); }
  if (c.fadeOut) { const f = w - c.fadeOut * S.pps; x.beginPath(); x.moveTo(w, top); x.lineTo(f, top); x.lineTo(w, h); x.fill(); x.beginPath(); x.moveTo(w, h); x.lineTo(f, top); x.stroke(); }
}
function drawRuler() {
  const w = viewW(), dp = Math.min(devicePixelRatio || 1, 2); ruler.width = w * dp; ruler.height = 28 * dp; ruler.style.width = w + 'px'; ruler.style.height = '28px'; const x = ruler.getContext('2d'); x.scale(dp, dp); const f = S.P.fps;
  const st = [1 / f, 2 / f, 5 / f, 10 / f, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(s => s * S.pps >= 74) || 1200, sub = st <= 5 / f ? Math.round(st * f) : st === 15 || st === 30 ? 3 : 5, x0 = sx();
  x.font = '500 11px "Archivo Variable"'; x.textBaseline = 'middle';
  for (let i = Math.floor(x0 / S.pps / st); i * st * S.pps < x0 + w; i++) { const p = i * st * S.pps - x0; x.fillStyle = '#5a6968'; x.fillRect(p, 14, 1, 14); for (let j = 1; j < sub; j++) x.fillRect(p + j * st * S.pps / sub, 23, 1, 5); x.fillStyle = '#a3b0ae'; if (i >= 0) x.fillText(st < 1 ? fmtT(i * st) : fmtT(i * st, false), p + 5, 13); }
  x.fillStyle = '#ff927d'; for (const m of S.P.markers) { const p = m * S.pps - x0; x.beginPath(); x.moveTo(p - 5, 0); x.lineTo(p + 5, 0); x.lineTo(p + 5, 6); x.lineTo(p, 11); x.lineTo(p - 5, 6); x.fill(); }
  if (mobile.matches) return; const p = S.t * S.pps - x0; x.fillStyle = '#ffd23e'; x.beginPath(); x.roundRect(p - 6, 12, 12, 9, 2); x.lineTo(p + 6, 20); x.lineTo(p, 28); x.lineTo(p - 6, 20); x.fill();
}
function head(follow) {
  $('#ph').style.left = HEAD() + S.t * S.pps + 'px'; $('#tc b').textContent = fmtT(S.t); $('#tc span').textContent = fmtT(total());
  if (mobile.matches) { if (!S._o && !S._scr) scrollTo2(S.t * S.pps); } else if (follow) { const p = S.t * S.pps - sc.scrollLeft; if (p > viewW() - 30 || p < 0) sc.scrollLeft = Math.max(0, S.t * S.pps - 60); } drawRuler();
}
let sq = 0; sc.addEventListener('scroll', () => { if (!sq) sq = requestAnimationFrame(() => { sq = 0; drawRuler(); drawClips(); }); if (mobile.matches && !S._o && !S.playing && Math.abs(sc.scrollLeft - setSL) > 1) { setSL = sc.scrollLeft; S._scr = true; go(q(clamp(sc.scrollLeft / S.pps, 0, total()))); S._scr = false; } });
new ResizeObserver(() => layout()).observe(sc);
function zoom(p, cx) { const old = S.pps; p = clamp(p, 2, 900); if (mobile.matches) { S.pps = p; layout(); return; } if (cx == null) { cx = S.t * old - sc.scrollLeft; if (cx < 0 || cx > viewW()) cx = viewW() / 2; } const t = (sc.scrollLeft + cx) / old; S.pps = p; timeline(); sc.scrollLeft = t * p - cx; $('#zoom').value = Math.log(p); paintRange($('#zoom')); layout(); }
function fit(min) { const T = total(); if (T && mobile.matches) zoom(clamp(viewW() * .92 / T, min === 1 ? 2 : 34, 160)); else if (T) { zoom(clamp((viewW() - 40) / T, 2, 240)); sc.scrollLeft = 0; } }
sc.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey || e.altKey) { e.preventDefault(); zoom(S.pps * Math.exp(-clamp(e.deltaY, -80, 80) * .006), e.clientX - sc.getBoundingClientRect().left - HEAD()); } }, { passive: false });
const xT = x => (x - sc.getBoundingClientRect().left - HEAD() + sx()) / S.pps;
function snapT(cands, skip, noHead) { // renvoie le décalage à appliquer
  $('#snap').hidden = true; if (!S.snap) return 0; const pts = [0, ...S.P.markers]; if (!noHead) pts.push(S._o ? S._t0 : S.t); S.P.clips.forEach(c => { if (!skip.has(c.id)) pts.push(S._o?.[c.id]?.start ?? c.start, (S._o?.[c.id]?.start ?? c.start) + (S._o?.[c.id]?.dur ?? c.dur)); });
  let b = 9 / S.pps, r = 0, at = null; for (const c of cands) for (const p of pts) { const d = p - c; if (Math.abs(d) < b) { b = Math.abs(d); r = d; at = p; } }
  if (at != null) { $('#snap').hidden = false; $('#snap').style.left = HEAD() + PAD() + at * S.pps + 'px'; } return r;
}
ruler.addEventListener('pointerdown', e => { if (mobile.matches) return; e.preventDefault(); const was = S.playing; if (was) pause(); const f = v => { S.scrubFree = 0; let t = Math.max(0, xT(v.clientX)); t += snapT([t], new Set(), true); go(q(t)); const r = sc.getBoundingClientRect(); if (v.clientX > r.right - 24) sc.scrollLeft += 14; if (v.clientX < r.left + HEAD() + 10) sc.scrollLeft -= 14; }; f(e); const m = v => f(v), u = () => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); $('#snap').hidden = true; }; addEventListener('pointermove', m); addEventListener('pointerup', u); addEventListener('pointercancel', u); });
const laneAt = y => { let r = null; let rs = [...rows.children]; rs.forEach((n, i) => { const b = n.getBoundingClientRect(); if (y >= b.top && y < b.bottom) r = S.P.tracks[i]; }); rs = rs.filter(n => n.offsetHeight); if (!r && rs.length) { if (y < rs[0].getBoundingClientRect().top) return 'top'; if (y > rs.at(-1).getBoundingClientRect().bottom) return 'bot'; } return r; };
rows.addEventListener('pointerdown', e => {
  if (e.button || e.target.closest('.hd')) return; const n = e.target.closest('.clip');
  if (!n) { // fond de piste : sélection au lasso ou déplacement de la tête
    if (e.pointerType === 'touch') { const y = e.clientX, z = e.clientY; const u = v => { removeEventListener('pointerup', u); removeEventListener('pointercancel', c2); if (Math.hypot(v.clientX - y, v.clientY - z) < 8) { S.sel.clear(); if (!mobile.matches) go(q(Math.max(0, xT(v.clientX)))); refresh(); } }, c2 = () => { removeEventListener('pointerup', u); removeEventListener('pointercancel', c2); }; addEventListener('pointerup', u); addEventListener('pointercancel', c2); return; }
    const mq = $('#marq'), ib = () => $('#inner').getBoundingClientRect(), b0 = ib(), ax = e.clientX - b0.left, ay = e.clientY - b0.top, base = e.shiftKey ? [...S.sel] : [];
    return drag(e, v => { const b = ib(), bx = v.clientX - b.left, by = v.clientY - b.top, l = Math.min(ax, bx), t = Math.min(ay, by), w = Math.abs(ax - bx), h = Math.abs(ay - by); mq.hidden = false; mq.style.cssText = `left:${l}px;top:${t}px;width:${w}px;height:${h}px`; S.sel = new Set(base); els.forEach((n, id) => { const r = n.getBoundingClientRect(); if (r.left - b.left < l + w && r.right - b.left > l && r.top - b.top < t + h && r.bottom - b.top > t) S.sel.add(id); n.classList.toggle('sel', S.sel.has(id)); }); }, (v, on) => { mq.hidden = true; if (!on) { S.sel = new Set(base); if (S.playing) pause(); go(q(Math.max(0, xT(v.clientX)))); } refresh(); });
  }
  const c = clipById(n.dataset.c), cl = e.target.classList, was = S.sel.has(c.id), add = e.shiftKey || e.ctrlKey || e.metaKey;
  const tch = e.pointerType === 'touch';
  if (tch && !/^(hl|hr2|fd)$/.test(e.target.className)) return hold(e, () => { if (was) S.sel.delete(c.id); else S.sel = new Set([c.id]); refresh(); }, () => { if (locked(c)) return toast('Piste verrouillée'); if (!was) { S.sel = new Set([c.id]); els.forEach((n, id) => n.classList.toggle('sel', id === c.id)); } n.classList.add('drag'); navigator.vibrate?.(12); begin(); });
  e.preventDefault(); document.activeElement?.blur(); begin();
  function begin() {
  if (add) { was ? S.sel.delete(c.id) : S.sel.add(c.id); refresh(); if (was) return; } else if (!was && !tch) { S.sel = new Set([c.id]); refresh(); }
  if (locked(c)) return; if (S.playing) pause();
  const o = S._o = Object.fromEntries(S.P.clips.map(x => [x.id, { start: x.start, dur: x.dur, in: x.in, track: x.track }])), reset = () => S.P.clips.forEach(x => Object.assign(x, o[x.id])), done = (v, on) => { S._o = null; $('#snap').hidden = true; rows.classList.remove('moving'); S.P.clips.forEach(x => delete x._float); if (on) { refresh(); commit(); } else if (tch) refresh(); }; S._t0 = S.t;
  if (cl.contains('fd')) { const k = n.children[4] === e.target ? 'fadeIn' : 'fadeOut', f0 = c[k]; return drag(e, (v, dx) => { c[k] = clamp(q(f0 + (k === 'fadeIn' ? dx : -dx) / S.pps), 0, c.dur - (k === 'fadeIn' ? c.fadeOut : c.fadeIn)); touch(); layout(); }, done); }
  if (cl.contains('hl') || cl.contains('hr2')) {
    const L = cl.contains('hl'), [pv, nx] = neighbors(c), i = o[c.id], fr = 1 / S.P.fps, m = mediaOf(c), later = clipsOn(c.track).filter(x => x.start > c.start + EPS);
    return drag(e, (v, dx) => {
      reset(); let d = dx / S.pps; d += snapT([(L ? i.start : i.start + i.dur) + d], new Set([c.id])); d = q(d);
      if (L) { let lo = isAV(c) ? -Math.floor(i.in / c.speed * S.P.fps + 1e-6) / S.P.fps : -1e9; if (!S.ripple) lo = Math.max(lo, pv ? end(pv) - i.start : -i.start); else if (!isAV(c)) lo = -3600; d = clamp(d, lo, i.dur - fr); if (isAV(c)) c.in = Math.max(0, i.in + d * c.speed); c.dur = i.dur - d; if (S.ripple) later.forEach(x => x.start = q(o[x.id].start - d)); else c.start = i.start + d; go(c.start); }
      else { let hi = isAV(c) && m ? Math.floor((m.dur - i.in) / c.speed * S.P.fps + 1e-6) / S.P.fps - i.dur : 1e9; if (!S.ripple && nx) hi = Math.min(hi, nx.start - i.start - i.dur); d = clamp(d, fr - i.dur, Math.max(hi, 0)); c.dur = i.dur + d; if (S.ripple) later.forEach(x => x.start = q(o[x.id].start + d)); S.scrubFree = 1e9; go(end(c) - fr); }
      touch(); if (S.dirty) layout();
    }, done);
  }
  // déplacement
  let fin = {}, mv = selAll().filter(x => !locked(x)).sort((a, b) => a.start - b.start), tr0 = trackById(c.track), mt = S.P.tracks.filter(t => t.type === tr0.type), extra = null, edge = 0, run = 0, last = null; const keep = new Set(mv.map(x => x.id)), sl = sc.scrollLeft;
  drag(e, (v, dx) => {
    const r = sc.getBoundingClientRect(); edge = v.clientX > r.right - 40 ? 1 : v.clientX < r.left + HEAD() + 24 ? -1 : 0; last = v; if (edge && !run) { run = setInterval(() => { if (!edge || !S._o) { clearInterval(run); run = 0; return; } const s0 = sc.scrollLeft; sc.scrollLeft += edge * 9; if (sc.scrollLeft !== s0) step2(last, last.clientX - e.clientX); }, 16); }
    step2(v, dx);
  }, finish);
  function step2(v, dx) {
    reset(); touch(); rows.classList.add('moving'); let d = (dx + sc.scrollLeft - sl) / S.pps; const mn = Math.min(...mv.map(x => o[x.id].start)); d = Math.max(d, -mn); d += snapT(mv.flatMap(x => [o[x.id].start + d, o[x.id].start + o[x.id].dur + d]), keep); d = Math.max(d, -mn);
    let ln = laneAt(v.clientY); extra = null; if (ln === 'top' && tr0.type === 'v') { extra = 'v'; ln = mt[0]; } else if (ln === 'bot' && tr0.type === 'a') { extra = 'a'; ln = mt.at(-1); }
    const di = ln?.type === tr0.type && !ln.lock ? mt.indexOf(ln) - mt.indexOf(tr0) : 0;
    mv.forEach(x => x._float = true); const M = mainV().id; let tail = 0;
    if (S.ripple) { [...mv].reverse().forEach(x => { if (o[x.id].track === M) S.P.clips.forEach(y => { if (!keep.has(y.id) && y.track === M && o[y.id].start >= o[x.id].start + o[x.id].dur - EPS) y.start = q(y.start - o[x.id].dur); }); }); S.P.clips.forEach(y => { if (!keep.has(y.id) && y.track === M) tail = Math.max(tail, end(y)); }); }
    for (const x of mv) { const ty = trackById(o[x.id].track).type, ts = S.P.tracks.filter(t => t.type === ty); let nt = ts[clamp(ts.findIndex(t => t.id === o[x.id].track) + (ty === tr0.type ? di : 0), 0, ts.length - 1)]; if (nt.lock) nt = trackById(o[x.id].track); if (!extra) { let at = o[x.id].start + d; if (S.ripple && nt.id === M && at > tail) at = tail; place(x, nt.id, at); if (nt.id === M) tail = Math.max(tail, end(x)); x._float = false; } fin[x.id] = { track: nt.id, start: extra ? q(o[x.id].start + d) : x.start }; }
    for (const x of mv) { x.start = o[x.id].start + d; x.track = fin[x.id].track; const n = els.get(x.id), ln2 = rows.querySelector(`[data-t="${x.track}"]`); n.classList.add('drag'); n.style.setProperty('translate', extra ? '0 ' + (extra === 'v' ? -trH(tr0) : trH(tr0)) + 'px' : `0 ${ln2.getBoundingClientRect().top - n.parentNode.getBoundingClientRect().top}px`); }
    touch(); layout(); S.dirty = true;
  }
  function finish(v, on) {
    clearInterval(run); mv.forEach(x => { const n = els.get(x.id); n.classList.remove('drag'); n.style.translate = ''; });
    if (on) { for (const x of mv) Object.assign(x, fin[x.id]); if (extra) { const t = spareTrack(extra); mv.filter(x => trackById(x.track).type === extra).forEach(x => x.track = t.id); } touch(); } else if (!add && S.sel.size > 1) { S.sel = new Set([c.id]); refresh(); } done(v, on);
  }
  }
});
rows.addEventListener('contextmenu', e => { const n = e.target.closest('.clip'); e.preventDefault(); if (lastPT === 'touch') return; if (n && !S.sel.has(n.dataset.c)) { S.sel = new Set([n.dataset.c]); refresh(); } menu(e.clientX, e.clientY, n ? [
  ['scissors', 'Couper ici', 'S', act.split], ['copy-plus', 'Dupliquer', 'Ctrl D', act.dup], ['copy', 'Copier', 'Ctrl C', act.copy], ['clipboard-paste', 'Coller', 'Ctrl V', act.paste, !S.clip], 0, ['audio-lines', 'Détacher le son', '', act.detach], ['snowflake', "Arrêt sur image", '', act.freeze], 0, ['trash-2', 'Supprimer', 'Suppr', () => act.del(0, false)], ['fold-horizontal', 'Supprimer et combler', 'Maj Suppr', () => act.del(0, true)]
] : [['clipboard-paste', 'Coller', 'Ctrl V', act.paste, !S.clip], ['fold-horizontal', 'Combler tous les trous', '', act.gaps], ['bookmark', 'Repère', 'M', act.marker]]); });
function menu(x, y, items) { const m = $('#ctx'); m.textContent = ''; items.forEach(i => m.append(i ? el('button', { role: 'menuitem', disabled: !!i[4], html: ic(i[0]) + `<span>${i[1]}</span>` + (i[2] ? `<kbd>${i[2]}</kbd>` : ''), onclick: () => { m.hidden = true; i[3](); } }) : el('hr'))); m.hidden = false; m.style.left = clamp(x, 6, innerWidth - m.offsetWidth - 6) + 'px'; m.style.top = clamp(y, 6, innerHeight - m.offsetHeight - 6) + 'px'; }
addEventListener('pointerdown', e => { if (!e.target.closest('#ctx') && !$('#ctx').hidden) { $('#ctx').hidden = true; if (mobile.matches) e.stopImmediatePropagation(); } }, true);

/* ---------- barre d'outils ---------- */
function tools() {
  $('#bU').disabled = H.i < 1; $('#bR').disabled = H.i >= H.a.length - 1; if (mobile.matches) return dock();
  const t = $('#tools'), h = S.sel.size > 0, b = (i, l, k, f, o = {}) => el('button', { className: 'tb' + (o.tog ? ' tog' : '') + (o.on ? ' on' : ''), title: l + (k ? ` (${k})` : ''), disabled: !!o.dis, html: ic(i) + (o.txt ? `<span>${o.txt}</span>` : ''), onclick: f, 'aria-pressed': o.tog ? String(!!o.on) : null }), sp = () => el('div', { className: 'sp' });
  if (!t.children.length || true) {
    const z = $('#zoom') || el('input', { type: 'range', id: 'zoom', min: Math.log(2), max: Math.log(900), step: .01, value: Math.log(S.pps), 'aria-label': 'Zoom de la timeline', oninput: e => { paintRange(e.target); zoom(Math.exp(+e.target.value)); } }), sl = t.scrollLeft, any = S.P.clips.length > 0;
    t.replaceChildren(b('undo-2', 'Annuler', 'Ctrl Z', () => travel(-1), { dis: H.i < 1 }), b('redo-2', 'Rétablir', 'Ctrl Maj Z', () => travel(1), { dis: H.i >= H.a.length - 1 }), sp(),
      b('scissors', 'Couper à la tête de lecture', 'S', act.split, { txt: 'Couper', dis: !any }), b('arrow-left-to-line', 'Enlever ce qui est avant', 'Q', act.trimL, { dis: !any }), b('arrow-right-to-line', 'Enlever ce qui est après', 'W', act.trimR, { dis: !any }), b('trash-2', 'Supprimer', 'Suppr', () => act.del(), { dis: !h }), b('copy-plus', 'Dupliquer', 'Ctrl D', act.dup, { dis: !h }), b('audio-lines', 'Détacher le son', '', act.detach, { dis: !h }), b('snowflake', 'Arrêt sur image', '', act.freeze, { dis: !any }), sp(),
      b('bookmark', 'Poser un repère', 'M', act.marker), b('mic', rec ? "Arrêter l'enregistrement" : 'Enregistrer une voix off', '', voice, { on: !!rec, tog: true, txt: rec ? 'Stop' : 'Voix off' }), el('div', { className: 'grow' }),
      b('magnet', 'Aimant : les clips se collent aux bords', 'N', () => { S.snap = !S.snap; tools(); }, { tog: true, on: S.snap, txt: 'Aimant' }), b('fold-horizontal', 'Combler : couper ou supprimer referme le trou', 'R', () => { S.ripple = !S.ripple; tools(); }, { tog: true, on: S.ripple, txt: 'Combler' }), sp(), b('zoom-out', 'Dézoomer', '-', () => zoom(S.pps / 1.5)), z, b('zoom-in', 'Zoomer', '+', () => zoom(S.pps * 1.5)), b('move-horizontal', 'Tout voir', 'Maj Z', () => fit())); t.scrollLeft = sl; paintRange(z);
  }
}
/* barre du bas sur téléphone : elle change selon la sélection */
function dock() {
  const c = sel1(), R = $('#rail'), kind = c ? c.kind + (S.sel.size > 1 ? '+' : '') : '', b = (i, l, f, o = {}) => el('button', { className: (o.on ? 'on ' : '') + (o.cl || ''), disabled: !!o.dis, html: ic(i) + `<span>${l}</span>`, onclick: f });
  const pan = (t, i, l) => b(i, l, () => { S.tab = t; openSheet('insp'); }), lib = (t, i, l) => b(i, l, () => { tab = t; openSheet('lib'); }), any = S.P.clips.length > 0;
  let k; if (c) {
    const v = c.kind === 'video', px = v || c.kind === 'image';
    k = [b('chevron-left', 'Retour', () => { S.sel.clear(); refresh(); }, { cl: 'back' }), b('scissors', 'Couper', act.split), b('trash-2', 'Supprimer', () => act.del(), { cl: 'del' }),
      c.kind === 'text' && pan('text', 'type', 'Texte'), c.kind === 'text' && pan('anim', 'sparkles', 'Animation'), isAV(c) && pan('son', 'volume-2', 'Son'), isAV(c) && pan('spd', 'gauge', 'Vitesse'), c.kind !== 'audio' && pan('pos', 'crop', 'Cadre'), px && lib('look', 'palette', 'Ambiance'), px && pan('col', 'sliders-horizontal', 'Couleur'), lib('trans', 'blend', 'Transition'),
      b('copy-plus', 'Dupliquer', act.dup), b('arrow-left', 'Avancer', () => swap(-1)), b('arrow-right', 'Reculer', () => swap(1)), b('arrow-left-to-line', 'Ôter avant', act.trimL), b('arrow-right-to-line', 'Ôter après', act.trimR), v && b('audio-lines', 'Détacher', act.detach), v && b('snowflake', 'Figer', act.freeze)];
  } else k = [b('plus', 'Ajouter', () => { S.addEnd = true; $('#file').click(); }, { cl: 'back' }), lib('media', 'film', 'Médias'), lib('text', 'type', 'Texte'), any && b('scissors', 'Couper', act.split), lib('trans', 'blend', 'Transitions'), lib('look', 'palette', 'Ambiances'), b('mic', rec ? 'Stop' : 'Voix off', voice, { on: !!rec }), lib('bg', 'square', 'Fonds'), b('settings-2', 'Projet', () => { S.sel.clear(); refresh(); openSheet('insp', 'Projet'); }), b('ellipsis', 'Plus', e => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.top - 300, [['magnet', S.snap ? 'Aimant : activé' : 'Aimant : coupé', '', () => { S.snap = !S.snap; toast(S.snap ? 'Aimant activé' : 'Aimant coupé'); }], ['fold-horizontal', S.ripple ? 'Refermer les trous : oui' : 'Refermer les trous : non', '', () => { S.ripple = !S.ripple; toast(S.ripple ? 'Les trous se referment tout seuls' : 'Les trous restent ouverts'); }], ['move-horizontal', 'Voir tout le montage', '', () => fit(1)], ['bookmark', 'Poser un repère', '', act.marker], 0, ['skip-back', 'Aller au début', '', () => go(0)], ['skip-forward', 'Aller à la fin', '', () => go(total())], ['pointer', 'Revoir les gestes', '', gestes]]); })];
  const x = R._k === kind ? R.scrollLeft : 0; R._k = kind; R.replaceChildren(...k.filter(Boolean)); R.scrollLeft = x;
}
let rec = null;
async function voice() {
  if (rec) return rec.stop(); let st; try { st = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return toast("Micro refusé ou introuvable. Autorise-le dans le navigateur."); }
  const ch = [], at = S.t; rec = new MediaRecorder(st); rec.ondataavailable = e => ch.push(e.data);
  rec.onstop = async () => { st.getTracks().forEach(t => t.stop()); rec = null; if (S.playing) pause(); tools(); try { const b = await audioCtx().decodeAudioData(await new Blob(ch).arrayBuffer()), m = await makeMedia(new File([wavBlob([b.getChannelData(0)], b.sampleRate)], `Voix off ${[...S.media.values()].filter(m => m.name.startsWith('Voix off')).length + 1}.wav`, { type: 'audio/wav' })); await addMedia(m); storeMedia(m); edit(() => { const c = fromMedia(m); c.start = q(at); c.track = freeTrack('a', c.start, c.dur).id; S.P.clips.push(c); touch(); S.sel = new Set([c.id]); }); renderLib(); } catch (e) { toast('Enregistrement illisible, réessaie'); } };
  rec.start(); tools(); if (S.t < total() - .1) play(); toast('Enregistrement en cours');
}

/* ---------- bibliothèque ---------- */
const TABS = [['media', 'film', 'Médias'], ['text', 'type', 'Textes'], ['trans', 'blend', 'Transitions'], ['look', 'palette', 'Ambiances'], ['bg', 'square', 'Fonds']];
let tab = 'media';
const sheet = n => mobile.matches && openSheet(n);
function openSheet(n, title) { document.body.dataset.sheet = n || ''; $('#shead b').textContent = title || (n === 'lib' ? TABS.find(t => t[0] === tab)[2] : n ? { text: 'Texte', anim: 'Animation', pos: 'Cadre', col: 'Couleur', son: 'Son', spd: 'Vitesse', trans: 'Transition' }[S.tab] || 'Projet' : ''); if (n === 'lib') { renderLib(); $('#lib').scrollTop = 0; } if (n === 'insp') { inspector(); $('#insp').scrollTop = 0; } if (!n) document.activeElement?.blur(); }
function tips() { try { if (localStorage.racordTips) return; localStorage.racordTips = 1; } catch (e) { } gestes(); }
const gestes = () => openD(el('h2', {}, 'Avec les doigts'), el('div', { className: 'gst' }, [['move-horizontal', 'Glisse la timeline', 'pour avancer ou reculer'], ['zoom-in', 'Pince la timeline', 'pour zoomer'], ['pointer', 'Touche un clip', 'pour voir ses actions en bas'], ['grip-vertical', 'Garde le doigt appuyé', 'pour déplacer un clip'], ['maximize', 'Pince l’image', 'pour agrandir ou tourner le clip choisi']].map(([i, a, b]) => el('div', { html: ic(i) + `<span><b>${a}</b> ${b}</span>` }))), el('div', { className: 'foot' }, el('button', { className: 'cta', onclick: () => dlg.close() }, 'Compris')));
function trackMenu(t, nm, x, y) {
  const tg = k => () => edit(() => { t[k] = !t[k]; });
  menu(x, y, [t.type === 'v' && [t.hide ? 'eye' : 'eye-off', t.hide ? `Afficher ${nm}` : `Masquer ${nm}`, '', tg('hide')], [t.mute ? 'volume-2' : 'volume-x', t.mute ? 'Remettre le son' : 'Couper le son', '', tg('mute')], [t.lock ? 'lock-open' : 'lock', t.lock ? 'Déverrouiller' : 'Verrouiller', '', tg('lock')]].filter(Boolean));
}
function spareTrack(type) { // sur téléphone les pistes vides sont masquées : on les réutilise avant d'en créer
  if (mobile.matches) { const ts = S.P.tracks.filter(t => t.type === type), used = ts.map((t, i) => clipsOn(t.id).length ? i : -1).filter(i => i >= 0), f = type === 'v' ? ts.slice(0, used[0] ?? 0).at(-1) : ts.slice((used.at(-1) ?? -1) + 1)[0]; if (f && !f.lock) return f; }
  return newTrack(type);
}
function swap(d) { // échange avec le voisin
  const c = sel1(); if (!c || locked(c)) return; const [p, n] = neighbors(c), o = d < 0 ? p : n; if (!o) return toast(d < 0 ? 'C’est déjà le premier clip' : 'C’est déjà le dernier clip'); const [a, b] = d < 0 ? [o, c] : [c, o];
  edit(() => { const s = a.start, gap = b.start - end(a); b.start = s; a.start = q(s + b.dur + gap); a.tr = b.tr = null; }); go(c.start);
}
/* appui court = toucher, appui long = saisir ; tout glissement avant reste un défilement */
function hold(e, tap, lift) {
  const x = e.clientX, y = e.clientY, id = e.pointerId, off = () => { clearTimeout(tm); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', off); },
    mv = v => { if (v.pointerId === id && Math.hypot(v.clientX - x, v.clientY - y) > 9) off(); }, up = v => { if (v.pointerId === id) { off(); if (!pinch) tap(); } }, tm = setTimeout(() => { off(); if (pinch) return; lifted = true; lift(); }, 300);
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', off); holdOff = off;
}
let lifted = false, pinch = null, holdOff = null, lastPT = ''; addEventListener('pointerdown', e => lastPT = e.pointerType, true);
const spread = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), angle = t => Math.atan2(t[1].clientY - t[0].clientY, t[1].clientX - t[0].clientX) * 180 / Math.PI;
document.addEventListener('touchmove', e => {
  if (lifted) return e.preventDefault(); if (!pinch || e.touches.length < 2) return; e.preventDefault(); const k = spread(e.touches) / pinch.d;
  if (pinch.c) { const c = pinch.c; c.scale = clamp(pinch.s * k, .05, 8); let a = pinch.r + angle(e.touches) - pinch.a; a = ((a + 180) % 360 + 360) % 360 - 180; const s = Math.round(a / 90) * 90; c.rot = Math.abs(a - s) < 7 ? s : Math.round(a); c.x = pinch.x + ((e.touches[0].clientX + e.touches[1].clientX) / 2 - pinch.mx) / cv.clientWidth; c.y = pinch.y + ((e.touches[0].clientY + e.touches[1].clientY) / 2 - pinch.my) / cv.clientHeight; if (Math.abs(c.x) < .02) c.x = 0; if (Math.abs(c.y) < .02) c.y = 0; guides(!c.x, !c.y); S.dirty = true; }
  else zoom(pinch.p * k);
}, { passive: false });
document.addEventListener('touchstart', e => {
  if (e.touches.length !== 2 || lifted || S._o) return; const T = e.touches;
  if (sc.contains(e.target)) { holdOff?.(); if (S.playing) pause(); pinch = { d: spread(T), p: S.pps }; }
  else if ($('#view').contains(e.target)) { const c = sel1(); if (S.sel.size === 1 && c.kind !== 'audio' && !locked(c)) { S._pin = true; pinch = { d: spread(T), a: angle(T), c, s: c.scale, r: c.rot, x: c.x, y: c.y, mx: (T[0].clientX + T[1].clientX) / 2, my: (T[0].clientY + T[1].clientY) / 2 }; } }
}, { passive: true });
for (const n of ['touchend', 'touchcancel']) document.addEventListener(n, e => { if (!e.touches.length) lifted = false; if (pinch && e.touches.length < 2) { if (pinch.c) { guides(); commit(); inspector(); } setTimeout(() => { pinch = null; S._pin = false; }, 30); } });
document.addEventListener('gesturestart', e => e.preventDefault());
sc.addEventListener('pointerdown', () => { if (mobile.matches && S.playing) pause(); }, true);
function rail() {
  if (mobile.matches) return dock();
  const sh = document.body.dataset.sheet; $('#rail').replaceChildren(...TABS.map(([k, i, l]) => el('button', { className: tab === k && (!mobile.matches || sh === 'lib') ? 'on' : '', html: ic(i) + `<span>${l}</span>`, onclick: () => { const same = tab === k; tab = k; if (mobile.matches) document.body.dataset.sheet = same && sh === 'lib' ? '' : 'lib'; rail(); renderLib(); } })), el('button', { className: 'mob' + (sh === 'insp' ? ' on' : ''), html: ic('sliders-horizontal') + '<span>Réglages</span>', onclick: () => { document.body.dataset.sheet = sh === 'insp' ? '' : 'insp'; rail(); } }));
}
let lq = 0; const renderLibSoon = () => { if (!lq) lq = setTimeout(() => { lq = 0; if (tab === 'media' || tab === 'look') renderLib(); }, 250); };
function grab(card, payload, thumb) { // glisser depuis la bibliothèque
  card.addEventListener('pointerdown', e => {
    if (e.button || e.pointerType === 'touch' || e.target.closest('.add,.rm')) return; e.preventDefault(); const gh = $('#ghost');
    drag(e, v => {
      if (gh.hidden) { gh.textContent = ''; const t = thumb && thumb(); if (t) { const k = mk(t.width, t.height); k.getContext('2d').drawImage(t, 0, 0); gh.append(k); } gh.append(el('span', {}, payload.name)); gh.hidden = false; }
      gh.style.left = v.clientX + 12 + 'px'; gh.style.top = v.clientY + 12 + 'px'; const l = laneAt(v.clientY), ty = payload.audio ? 'a' : 'v', inT = v.clientY > sc.getBoundingClientRect().top; [...rows.children].forEach((n, i) => n.classList.toggle('over', inT && S.P.tracks[i] === l && (payload.fx || l.type === ty)));
      if (inT && !payload.fx) snapT([Math.max(0, xT(v.clientX))], new Set());
    }, (v, on) => {
      gh.hidden = true; [...rows.children].forEach(n => n.classList.remove('over')); $('#snap').hidden = true; if (!on) return payload.tap && payload.tap();
      const r = sc.getBoundingClientRect(), over = v.clientY > r.top && v.clientX > r.left + HEAD();
      if (payload.fx) { const n = document.elementFromPoint(v.clientX, v.clientY)?.closest('.clip'); if (n) payload.fx(clipById(n.dataset.c)); return; }
      if (!over) { const b = cv.getBoundingClientRect(); if (v.clientX > b.left && v.clientX < b.right && v.clientY > b.top && v.clientY < b.bottom) edit(() => payload.over()); return; }
      let l = laneAt(v.clientY), t = Math.max(0, xT(v.clientX)); t += snapT([t], new Set()); $('#snap').hidden = true; const ty = payload.audio ? 'a' : 'v';
      edit(() => { const c = payload.make(); if (l === 'top' && ty === 'v' || l === 'bot' && ty === 'a') l = newTrack(ty); if (!l?.type || l.type !== ty || l.lock) l = freeTrack(ty, t, c.dur); S.P.clips.push(c); touch(); place(c, l.id, t); touch(); S.sel = new Set([c.id]); });
    });
  });
  card.addEventListener('click', e => { if (lastPT === 'touch' && !e.target.closest('.add,.rm')) payload.tap && payload.tap(); });
  card.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === card) payload.tap && payload.tap(); });
}
const card = (thumb, name, o = {}) => el('div', { className: 'card' + (o.on ? ' on' : ''), tabIndex: 0, role: 'button', title: o.title || name }, el('div', { className: 'th', style: o.st }, thumb), o.d && el('span', { className: 'd', style: 'bottom:32px' }, o.d), el('span', { className: 'nm' }, name));
const TEXTS = [
  ['Titre', { text: 'Ton titre', size: 150, animIn: 'up' }], ['Accroche', { text: 'Regarde ça', font: 'Archivo Variable', bold: true, size: 92, color: '#1d2021', bgOn: true, shadow: 0, animIn: 'pop', animOut: 'pop', animDur: .35 }],
  ['Bandeau', { text: 'Prénom Nom', font: 'Archivo Variable', bold: true, size: 54, x: -.27, y: .34, align: 'left', bgOn: true, bgCol: '#1d2021', bgOp: .85, shadow: 0, animIn: 'slide', animOut: 'fade' }], ['Sous-titre', { text: 'Le texte de ton sous-titre', font: 'Archivo Variable', bold: true, size: 56, y: .38, stroke: .35, shadow: .2, animIn: 'none', animOut: 'none' }],
  ['Épique', { text: 'La légende\ncommence', font: 'Cinzel', bold: true, size: 110, ls: .06, color: '#f3e3bd', shadow: .7, animDur: 1.2 }], ['Élégant', { text: 'Un dimanche\nd’hiver', font: 'DM Serif Display', size: 130, lh: 1, animDur: .9 }],
  ['Manuscrit', { text: 'petit souvenir', font: 'Caveat', bold: true, size: 150, rot: -4, animIn: 'words' }], ['Machine', { text: 'Paris, 23 h 40', font: 'Courier Prime', size: 76, animIn: 'type', animOut: 'none', animDur: 1.4 }],
  ['Générique', { text: 'réalisé par\nPRÉNOM NOM', font: 'Bebas Neue', size: 100, ls: .12, lh: 1.15, animDur: 1 }], ['Compteur', { text: '01', font: 'Bebas Neue', size: 420, animIn: 'stretch', animOut: 'pop', color: '#ffd23e', shadow: 0 }]
];
export const LOOKS = [['Original', {}], ['Cinéma', { con: .16, sat: -.1, temp: -.12, tint: -.08, fade: .14, vig: .35 }], ['Doré', { temp: .5, exp: .1, sat: .12, con: .05, vig: .2 }], ['Glacial', { temp: -.55, sat: -.2, con: .12 }], ['Noir et blanc', { sat: -1, con: .22 }], ['Argentique', { sat: -.18, temp: .22, fade: .4, grain: .5, vig: .25, con: .1 }], ['Éclatant', { sat: .45, con: .16, exp: .06 }], ['Nuit', { exp: -.75, temp: -.5, sat: -.3, con: .15, vig: .5 }], ['Rêve', { exp: .25, con: -.18, sat: .1, tint: .25, fade: .35, blur: .03 }], ['Brut', { con: .5, sat: -.45, grain: .4, vig: .4 }]];
const demoImg = (() => { let k; return () => { if (k) return k; k = mk(160, 100); const x = k.getContext('2d'), s = x.createLinearGradient(0, 0, 0, 70); s.addColorStop(0, '#5f9fd0'); s.addColorStop(1, '#f6cfa0'); x.fillStyle = s; x.fillRect(0, 0, 160, 100); x.fillStyle = '#ffe9b0'; x.beginPath(); x.arc(112, 42, 11, 0, 7); x.fill();[['#6f8f86', 58, 26, .04, 0], ['#47706a', 70, 16, .07, 2], ['#2c4f3f', 84, 9, .11, 4]].forEach(([c, y, a, f, p]) => { x.fillStyle = c; x.beginPath(); x.moveTo(0, 100); for (let i = 0; i <= 160; i += 4) x.lineTo(i, y + Math.sin(i * f + p) * a * .6 + Math.sin(i * f * 2.3 + p) * a * .3); x.lineTo(160, 100); x.fill(); }); return k; }; })();
function lookSrc() { const c = sel1(), m = c && mediaOf(c); return (m?.thumbs.length && thumbAt(m, srcTime(c, clamp(S.t, c.start, end(c))))) || demoImg(); }
function transTarget(c) { // coupe la plus proche si rien n'est sélectionné
  if (c) return c; if (S.sel.size) return sel1(); const l = S.P.clips.filter(x => { const [p] = neighbors(x); return p && Math.abs(end(p) - x.start) < .02; }); return l.sort((a, b) => Math.abs(a.start - S.t) - Math.abs(b.start - S.t))[0];
}
function setTrans(k, c) { c = transTarget(c); if (!c) return toast('Il faut deux clips collés, ou un clip sélectionné'); edit(() => { const all = S.sel.has(c.id) ? selAll() : [c]; all.forEach(x => x.tr = k ? { type: k, dur: Math.min(x.tr?.dur || .6, x.dur) } : null); S.sel = new Set(all.map(x => x.id)); }); if (k) { go(Math.max(0, c.start - .5)); play(); } }
function renderLib() {
  const L = $('#lib'), top = L.scrollTop, kids = [];
  if (tab === 'media') {
    const ms = [...S.media.values()]; kids.push(el('h2', {}, 'Médias'));
    if (!ms.length) kids.push(el('button', { className: 'dropz', html: ic('image-up') + '<b>Ajouter des fichiers</b><span class="hint">ou glisse-les n’importe où dans la fenêtre</span>', onclick: () => $('#file').click() }));
    else {
      kids.push(el('button', { className: 'sec', style: 'width:100%;margin-bottom:12px', html: ic('plus') + 'Importer', onclick: () => $('#file').click() }));
      kids.push(el('div', { className: 'grid' }, ms.map(m => {
        const k = mk(160, 100), x = k.getContext('2d'), t = m.thumbs[Math.floor(m.thumbs.length / 3)]?.c;
        if (t) { const z = Math.max(160 / t.width, 100 / t.height); x.drawImage(t, 80 - t.width * z / 2, 50 - t.height * z / 2, t.width * z, t.height * z); } else if (m.kind === 'audio') { x.fillStyle = '#7ecb9b'; for (let i = 0; i < 40; i++) { let v = 0; if (m.peaks) for (let j = Math.floor(i / 40 * m.peaks.length), e = (i + 1) / 40 * m.peaks.length; j < e; j++) v = Math.max(v, m.peaks[j]); const h = Math.max(3, v / (m.pmax || 1) * 62); x.fillRect(i * 4 + 1, 50 - h / 2, 2.4, h); } }
        const c = card(k, prep(m) ? `Préparation ${prep(m)}` : m.perr ? `${m.name} (sans copie légère)` : m.name, { title: m.perr ? 'Ce navigateur ne peut pas alléger cette vidéo. Convertis-la en MP4 (H.264) pour un aperçu fluide.' : m.name, d: m.kind === 'image' ? '' : fmtT(m.dur, false) });
        c.append(el('button', { className: 'add', title: 'Ajouter au montage', html: ic('plus'), onclick: () => { edit(() => append(m)); if (S.P.clips.length === 1) fit(); toast('Ajouté à la fin'); } }), el('button', { className: 'rm', title: 'Retirer le média', html: ic('trash-2'), onclick: () => removeMedia(m) }));
        grab(c, { name: m.name, tap: () => { if (lastPT !== 'touch') return; edit(() => append(m)); if (S.P.clips.length === 1) fit(); go(sel1().start); toast('Ajouté à la fin'); }, audio: m.kind === 'audio', make: () => { autoFormat(m); return fromMedia(m); }, over: () => { autoFormat(m); addOver(fromMedia(m)); } }, () => k); c.addEventListener('dblclick', e => { if (!e.target.closest('button')) edit(() => append(m)); }); return c;
      })), el('p', { className: 'hint', style: 'margin-top:14px' }, 'Glisse un média sur une piste, ou double-clique pour l’ajouter à la fin.'));
    }
  }
  if (tab === 'text') kids.push(el('h2', {}, 'Textes'), el('div', { className: 'grid' }, TEXTS.map(([n, o]) => {
    const k = mk(320, 200), c = mkClip('text', { ...TEXT0, ...o, start: 0, dur: 4, track: '' }), x = k.getContext('2d'); x.fillStyle = '#1b2122'; x.fillRect(0, 0, 320, 200); const z = (l => Math.min(270 / l.bw, 130 / l.bh))(textLayout(x, c, 320, 200)); drawLayer(x, { c: { ...c, x: 0, y: 0, scale: z } }, 2, null, 320, 200);
    const add = () => { S.tab = 'text'; edit(() => addOver({ ...structuredClone(c), id: uid(), start: 0 })); if (S.P.clips.length === 1) fit(); if (S.t < .01 || c.animIn !== 'none') go(Math.min(end(sel1()), sel1().start + Math.min(c.animDur, 1.5))); sheet('insp'); $('#insp textarea')?.focus({ preventScroll: true }); $('#insp textarea')?.select(); }; const d = card(k, n); grab(d, { name: n, tap: add, make: () => { S.tab = 'text'; return { ...structuredClone(c), id: uid() }; }, over: add }, () => k); return d;
  })));
  if (tab === 'trans') {
    const cur = sel1()?.tr?.type; kids.push(el('h2', {}, 'Transitions'), el('p', { className: 'hint', style: 'margin-bottom:12px' }, 'Choisis un effet : il se pose au début du clip sélectionné, ou à la coupe la plus proche.'));
    const pa = (x, p, t) => { x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#000'; x.fillRect(0, 0, 160, 100); const D = (c1, c2) => a => { x.globalAlpha = a; x.fillStyle = c1; x.fillRect(0, 0, 160, 100); x.fillStyle = c2; x.beginPath(); x.arc(80, 50, 24, 0, 7); x.fill(); }; withMod(x, TRANS[t][1](p), 160, 100, D('#79b4e6', '#3f6f96')); withMod(x, TRANS[t][2](p), 160, 100, D('#ff927d', '#b4503d')); };
    kids.push(el('div', { className: 'grid' }, Object.keys(TRANS).map(t => { const k = mk(160, 100), x = k.getContext('2d'); pa(x, t === 'black' || t === 'flash' ? .3 : .45, t); const d = card(k, TRANS[t][0], { on: cur === t }); let r = 0; d.addEventListener('pointerenter', () => { const s = performance.now(), f = n => { pa(x, clamp(((n - s) / 900 % 1.4), 0, 1), t); r = requestAnimationFrame(f); }; cancelAnimationFrame(r); r = requestAnimationFrame(f); }); d.addEventListener('pointerleave', () => { cancelAnimationFrame(r); pa(x, .45, t); }); grab(d, { name: TRANS[t][0], tap: () => setTrans(t), fx: c => setTrans(t, c) }, () => k); return d; })));
    if (cur) kids.push(el('button', { className: 'sec', style: 'width:100%;margin-top:14px', onclick: () => setTrans(null) }, 'Enlever la transition'));
  }
  if (tab === 'look') {
    const c = sel1(); kids.push(el('h2', {}, 'Ambiances'), el('div', { className: 'grid' }, LOOKS.map(([n, o]) => { const s = lookSrc(), k = mk(200, 125), x = k.getContext('2d'), v = { ...LOOK0, ...o, keySim: 0, keySoft: 0 }, r = FX.active(v) ? FX.run(s, 200, 200 * s.height / s.width, v, 0) : s, z = Math.max(200 / r.width, 125 / r.height); x.drawImage(r, 100 - r.width * z / 2, 62 - r.height * z / 2, r.width * z, r.height * z); const ap = t => { const l = t && !S.sel.has(t.id) ? [t] : selAll(); const w = (l.length ? l : layersAt(S.t).map(a => a.c)).filter(a => a.kind === 'video' || a.kind === 'image'); if (!w.length) return toast('Sélectionne une vidéo ou une photo'); edit(() => { w.forEach(a => Object.assign(a, LOOK0, o)); S.sel = new Set(w.map(a => a.id)); }); }; const d = card(k, n, { on: c && c.kind !== 'text' && c.kind !== 'audio' && Object.keys(LOOK0).every(q => Math.abs(c[q] - (o[q] || 0)) < .001) }); grab(d, { name: n, tap: () => ap(), fx: ap }, () => k); return d; })));
  }
  if (tab === 'bg') {
    const put = (a, b) => { edit(() => addOver(mkClip('color', { color: a, color2: b, dur: 4 }))); if (S.P.clips.length === 1) fit(); };
    const mkb = (n, a, b) => { const k = mk(16, 10), x = k.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 10); gr.addColorStop(0, a); gr.addColorStop(1, b || a); x.fillStyle = gr; x.fillRect(0, 0, 16, 10); const d = card(k, n); grab(d, { name: n, tap: () => put(a, b), make: () => mkClip('color', { color: a, color2: b, dur: 4 }), over: () => put(a, b) }, () => k); return d; };
    kids.push(el('h2', {}, 'Fonds'), el('p', { className: 'hint', style: 'margin-bottom:12px' }, 'Des plans de couleur pour poser un titre ou un générique.'), el('div', { className: 'grid' }, [['Noir', '#000000'], ['Blanc', '#ffffff'], ['Papier', '#efe9dc'], ['Encre', '#18222e'], ['Jaune', '#ffd23e'], ['Corail', '#ff6f59'], ['Aube', '#28456b', '#f2a97f'], ['Forêt', '#0f2b24', '#5d8f6b'], ['Braise', '#1a0d12', '#c23b22'], ['Lagon', '#0b3954', '#5fc9c4']].map(a => mkb(...a))));
  }
  L.replaceChildren(...kids); L.scrollTop = L._t === tab ? top : 0; L._t = tab;
}
function removeMedia(m) { const n = S.P.clips.filter(c => c.media === m.id).length, go2 = () => { S.media.delete(m.id); m.dead = true; tx('media', 'readwrite', s => s.delete(m.id)).catch(() => { }); S.P.clips.filter(c => c.media === m.id).forEach(c => { drop(c.id); S.sel.delete(c.id); }); edit(() => { S.P.clips = S.P.clips.filter(c => c.media !== m.id); touch(); }); dropProxy(m.id); H.a = []; H.i = -1; commit(); renderLib(); }; n ? ask('Retirer ce média ?', `Il est utilisé par ${n} clip${n > 1 ? 's' : ''} du montage, qui ${n > 1 ? 'seront supprimés' : 'sera supprimé'}. Cette action ne s'annule pas.`, 'Retirer', go2) : go2(); }

/* ---------- réglages ---------- */
const paintRange = r => { const a = +r.min, b = +r.max, p = v => (v - a) / (b - a) * 100, z = a < 0 && b > 0 && r.id !== 'zoom' ? p(0) : 0, v = p(+r.value); r.style.setProperty('--a', Math.min(z, v) + '%'); r.style.setProperty('--b', Math.max(z, v) + '%'); };
function slider(label, get, set, min, max, step, def, k = 1, unit = '') {
  const v = get(), r = el('input', { type: 'range', min, max, step, value: v, 'aria-label': label }), dg = k === 1 ? (step < .1 ? 2 : step < 1 ? 1 : 0) : 0, n = el('input', { type: 'number', step: step * k, value: +(v * k).toFixed(dg), 'aria-label': label + ' (valeur)' });
  const ap = (x, from) => { set(x); if (from !== r) r.value = x; if (from !== n) n.value = +(x * k).toFixed(dg); paintRange(r); touch(); };
  r.oninput = () => ap(+r.value, r); r.onchange = () => { layout(); commit(); }; n.onchange = () => { ap(clamp((+n.value || 0) / k, min, max)); layout(); commit(); }; paintRange(r); r.ondblclick = () => { ap(def); layout(); commit(); };
  return el('div', { className: 'f' }, el('label', {}, el('span', {}, label), el('span', {}, n, unit)), r);
}
const seg = (opts, cur, f) => el('div', { className: 'seg', style: 'margin-bottom:12px' }, opts.map(([v, l, i]) => el('button', { className: cur === v ? 'on' : '', title: l, html: i ? ic(i) : l, 'aria-pressed': String(cur === v), onclick: () => f(v) })));
const chk = (l, v, f) => el('label', { className: 'chk' }, l, el('input', { type: 'checkbox', checked: v, onchange: e => f(e.target.checked) }));
const colr = (l, v, f) => el('label', { className: 'chk' }, l, el('input', { type: 'color', value: v, oninput: e => { f(e.target.value); touch(); }, onchange: () => { commit(); drawClipsSoon(); } }));
const lab = t => el('div', { className: 'lab' }, t);
const drop2 = (l, opts, v, f) => el('div', { className: 'f' }, el('label', {}, l), el('select', { 'aria-label': l, onchange: e => f(e.target.value) }, opts.map(([k, n]) => el('option', { value: k, selected: k === v }, n))));
function inspector() {
  const I = $('#insp'), c = sel1(), top = I.scrollTop, k = []; if (!c) { I.replaceChildren(...projPanel()); return; }
  const all = selAll(), P = (l, key, a, b, s, d, m, u) => slider(l, () => c[key], v => all.forEach(x => x[key] = v), a, b, s, d, m, u), set = (key, v) => edit(() => all.forEach(x => x[key] = v)), vis = c.kind !== 'audio', px = c.kind === 'video' || c.kind === 'image';
  const T = []; if (c.kind === 'text') T.push(['text', 'Texte'], ['anim', 'Animation']); if (vis) T.push(['pos', 'Cadre']); if (px) T.push(['col', 'Couleur']); if (isAV(c)) T.push(['son', 'Son']); if (isAV(c)) T.push(['spd', 'Vitesse']); T.push(['trans', T.length > 4 ? 'Trans.' : 'Transition']);
  if (!T.some(t => t[0] === S.tab)) S.tab = T[0][0];
  k.push(el('div', { className: 'cname', style: `--c:var(${KC[c.kind]})` }, el('i'), el('span', {}, all.length > 1 ? `${all.length} clips sélectionnés` : nameOf(c))), el('div', { className: 'tabs' }, T.map(([t, l]) => el('button', { className: S.tab === t ? 'on' : '', onclick: () => { S.tab = t; I.scrollTop = 0; inspector(); } }, l))));
  if (S.tab === 'text') {
    const ta = el('textarea', { value: c.text, 'aria-label': 'Texte', oninput: () => { c.text = ta.value; touch(); els.get(c.id).children[1].textContent = nameOf(c); drawClipsSoon(); overlay(); }, onchange: commit }); k.push(el('div', { className: 'f' }, ta), drop2('Police', FONTS.map(f => [f, f.replace(' Variable', '')]), c.font, v => set('font', v)), P('Taille', 'size', 16, 500, 1, 130),
      seg([['left', 'Gauche', 'text-align-start'], ['center', 'Centre', 'text-align-center'], ['right', 'Droite', 'text-align-end']], c.align, v => set('align', v)), el('div', { className: 'seg', style: 'margin-bottom:12px' }, [['bold', 'Gras', 'bold'], ['italic', 'Italique', 'italic'], ['upper', 'Majuscules', 'case-upper']].map(([a, l, i]) => el('button', { className: c[a] ? 'on' : '', title: l, html: ic(i), onclick: () => set(a, !c[a]) }))),
      colr('Couleur', c.color, v => all.forEach(x => x.color = v)), P('Contour', 'stroke', 0, 1, .01, 0, 100, ' %')); if (c.stroke) k.push(colr('Couleur du contour', c.strokeCol, v => all.forEach(x => x.strokeCol = v)));
    k.push(P('Ombre', 'shadow', 0, 1, .01, 0, 100, ' %'), P('Interligne', 'lh', .7, 2, .01, 1.1), P('Espacement', 'ls', -.1, .6, .01, 0, 100, ' %'), chk('Fond derrière le texte', c.bgOn, v => set('bgOn', v))); if (c.bgOn) k.push(colr('Couleur du fond', c.bgCol, v => all.forEach(x => x.bgCol = v)), P('Opacité du fond', 'bgOp', 0, 1, .01, 1, 100, ' %'), P('Marge', 'bgPad', 0, 1, .01, .3, 100, ' %'), P('Arrondi', 'bgR', 0, .5, .01, .12, 200, ' %'));
  }
  if (S.tab === 'anim') { const op = Object.entries(TANIM); k.push(drop2('Entrée', op, c.animIn, v => { set('animIn', v); go(c.start); play(); }), drop2('Sortie', op, c.animOut, v => set('animOut', v)), P('Durée de l’animation', 'animDur', .1, 5, .05, .5, 1, ' s')); }
  if (S.tab === 'pos') {
    if (px) k.push(lab('Remplissage'), seg([['contain', 'Entier'], ['cover', 'Remplir'], ['blur', 'Fond flou'], ['stretch', 'Étirer']], c.fit, v => set('fit', v)));
    k.push(P('Échelle', 'scale', .05, 4, .01, 1, 100, ' %'), P('Horizontal', 'x', -1, 1, .005, 0, 100, ' %'), P('Vertical', 'y', -1, 1, .005, 0, 100, ' %'), P('Rotation', 'rot', -180, 180, 1, 0, 1, '°'), P('Opacité', 'op', 0, 1, .01, 1, 100, ' %'));
    if (px) k.push(el('div', { className: 'seg', style: 'margin-bottom:12px' }, el('button', { className: c.flipH ? 'on' : '', title: 'Miroir horizontal', html: ic('flip-horizontal'), onclick: () => set('flipH', !c.flipH) }), el('button', { className: c.flipV ? 'on' : '', title: 'Miroir vertical', html: ic('flip-vertical'), onclick: () => set('flipV', !c.flipV) })), el('div', { className: 'hr' }), drop2('Mouvement', [['none', 'Aucun'], ['in', 'Zoom avant lent'], ['out', 'Zoom arrière lent'], ['left', 'Travelling gauche'], ['right', 'Travelling droite']], c.motion, v => set('motion', v)), ...(c.motion !== 'none' ? [P('Amplitude', 'motionAmt', .03, .6, .01, .15, 100, ' %')] : []), el('div', { className: 'hr' }), P('Rogner à gauche', 'cl', 0, .9, .005, 0, 100, ' %'), P('Rogner à droite', 'cr', 0, .9, .005, 0, 100, ' %'), P('Rogner en haut', 'ct', 0, .9, .005, 0, 100, ' %'), P('Rogner en bas', 'cb', 0, .9, .005, 0, 100, ' %'), P('Coins arrondis', 'radius', 0, 1, .01, 0, 100, ' %'));
    if (c.kind === 'color') k.push(colr('Couleur', c.color, v => all.forEach(x => x.color = v)), chk('Dégradé', !!c.color2, v => set('color2', v ? '#1d2021' : null)), ...(c.color2 ? [colr('Couleur du bas', c.color2, v => all.forEach(x => x.color2 = v))] : []));
    k.push(el('button', { className: 'sec', style: 'width:100%', onclick: () => edit(() => all.forEach(x => { for (const a of ['x', 'y', 'scale', 'rot', 'op', 'flipH', 'flipV', 'cl', 'cr', 'ct', 'cb', 'radius', 'motion']) x[a] = CLIP0[a]; })) }, 'Réinitialiser'));
  }
  if (S.tab === 'col') {
    const u = [100, ' %']; k.push(P('Exposition', 'exp', -2, 2, .02, 0), P('Contraste', 'con', -.8, 1, .01, 0, ...u), P('Saturation', 'sat', -1, 1.5, .01, 0, ...u), P('Température', 'temp', -1, 1, .01, 0, ...u), P('Teinte verte / rose', 'tint', -1, 1, .01, 0, ...u), P('Rotation des couleurs', 'hue', -180, 180, 1, 0, 1, '°'), P('Voile', 'fade', 0, 1, .01, 0, ...u), P('Vignettage', 'vig', 0, 1, .01, 0, ...u), P('Grain', 'grain', 0, 1, .01, 0, ...u), P('Flou', 'blur', 0, 1, .01, 0, ...u), el('div', { className: 'hr' }), chk('Incrustation fond vert', c.key, v => set('key', v)));
    if (c.key) k.push(colr('Couleur à effacer', c.keyCol, v => all.forEach(x => x.keyCol = v)), P('Tolérance', 'keySim', 0, 1, .01, .28, ...u), P('Douceur', 'keySoft', 0, 1, .01, .1, ...u));
    k.push(el('button', { className: 'sec', style: 'width:100%', onclick: () => edit(() => all.forEach(x => Object.assign(x, LOOK0, { key: false }))) }, 'Réinitialiser'));
  }
  if (S.tab === 'son') { const m = mediaOf(c); if (m && !m.audio && c.kind === 'video') k.push(el('p', { className: 'hint' }, 'Cette vidéo n’a pas de son.')); else { k.push(chk('Muet', c.mute, v => set('mute', v)), P('Volume', 'vol', 0, 3, .01, 1, 100, ' %')); if (c.kind === 'video') k.push(el('button', { className: 'sec', style: 'width:100%;margin-bottom:12px', html: ic('audio-lines') + 'Détacher le son', onclick: act.detach })); } k.push(...fades(c, all)); }
  if (S.tab === 'spd') {
    const sp = v => all.forEach(x => { if (!isAV(x)) return; const src = x.dur * x.speed, d = Math.max(1 / S.P.fps, q(src / v - .4 / S.P.fps)), e0 = end(x); x.speed = v; const dl = d - x.dur; x.dur = d; const nx = clipsOn(x.track).filter(y => y !== x && y.start >= e0 - EPS); if (S.ripple || (nx[0] && end(x) > nx[0].start)) { const sh = S.ripple ? dl : end(x) - nx[0].start; nx.forEach(y => y.start = q(y.start + sh)); } touch(); });
    k.push(el('div', { className: 'seg', style: 'margin-bottom:12px' }, [.25, .5, 1, 1.5, 2, 4].map(v => el('button', { className: Math.abs(c.speed - v) < .001 ? 'on' : '', onclick: () => edit(() => sp(v)) }, String(v).replace('.', ',') + '×'))));
    const o = JSON.stringify(S.P.clips.map(x => [x.id, x.start, x.dur, x.speed])), sl = slider('Vitesse', () => c.speed, v => { JSON.parse(o).forEach(([i, s, d, z]) => Object.assign(clipById(i), { start: s, dur: d, speed: z })); touch(); sp(v); layout(); }, .1, 4, .05, 1, 1, '×'); sl.querySelectorAll('input').forEach(i => i.addEventListener('change', () => inspector())); k.push(sl, chk('Garder la tonalité de la voix', c.pitch, v => set('pitch', v)), el('p', { className: 'hint' }, `Durée du clip : ${fmtT(c.dur)}`));
  }
  if (S.tab === 'trans') {
    k.push(drop2('Au début du clip', [['', 'Coupe franche'], ...Object.entries(TRANS).map(([a, b]) => [a, b[0]])], c.tr?.type || '', v => setTrans(v || null))); if (c.tr) k.push(slider('Durée', () => c.tr.dur, v => all.forEach(x => x.tr && (x.tr.dur = v)), .1, 3, .05, .6, 1, ' s')); if (!isAV(c)) k.push(...fades(c, all));
  }
  I.replaceChildren(...k); I.scrollTop = top;
}
const fades = (c, all) => [slider('Fondu d’entrée', () => c.fadeIn, v => all.forEach(x => x.fadeIn = Math.min(v, x.dur)), 0, 5, .05, 0, 1, ' s'), slider('Fondu de sortie', () => c.fadeOut, v => all.forEach(x => x.fadeOut = Math.min(v, x.dur)), 0, 5, .05, 0, 1, ' s')];
function setFormat(w, h) { edit(() => { S.P.w = w; S.P.h = h; S.P.touched = true; }); sizeView(); }
const projPanel = () => { const P = S.P; return [el('h2', {}, 'Projet'), lab('Format'), el('div', { className: 'seg', style: 'margin-bottom:14px' }, FORMATS.map(([n, w, h, d]) => el('button', { className: P.w === w && P.h === h ? 'on' : '', title: d, onclick: () => setFormat(w, h) }, n))), lab('Images par seconde'), seg([[24, '24'], [25, '25'], [30, '30'], [50, '50'], [60, '60']], P.fps, v => edit(() => { P.fps = v; P.clips.forEach(c => { c.start = q(c.start); }); })), colr('Couleur de fond', P.bg, v => P.bg = v), el('div', { className: 'hr' }), el('p', { className: 'hint' }, P.clips.length ? 'Sélectionne un clip dans la timeline pour régler son cadre, ses couleurs, son volume ou sa vitesse.' : 'Le format s’adapte tout seul à ta première vidéo.')]; };

/* ---------- dialogues ---------- */
const dlg = $('#dlg'); const openD = (...k) => { dlg.replaceChildren(...k); dlg.open || dlg.showModal(); };
function ask(t, m, ok, f) { openD(el('h2', {}, t), el('p', { className: 'hint', style: 'font-size:14px' }, m), el('div', { className: 'foot' }, el('button', { className: 'sec', onclick: () => dlg.close() }, 'Annuler'), el('button', { className: 'cta', style: 'padding:0 16px', onclick: () => { dlg.close(); f(); } }, ok))); }
const safe = () => S.P.name.replace(/[^\p{L}\d ._-]/gu, '').trim() || 'montage';
const save = (b, n) => { const u = URL.createObjectURL(b), a = el('a', { href: u, download: n }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
const X = { format: 'mp4', res: 1080, fps: 0, quality: 'high' };
function exportDlg() {
  if (!S.P.clips.length) return toast('Ajoute au moins un clip avant d’exporter'); if (S.playing) pause(); X.fps ||= S.P.fps;
  const d = () => {
    const [w, h] = outSize(S.P, X.res), vid = X.format === 'mp4' || X.format === 'webm', T = total(), sz = X.format === 'wav' ? T * 192000 : (bitrateOf(X, w, h) * .8 + 192000) / 8 * T, up = (k, v) => { X[k] = v; d(); };
    openD(el('h2', {}, 'Exporter'), lab('Format'), seg([['mp4', 'MP4'], ['webm', 'WebM'], ['wav', 'Son seul (WAV)'], ['png', 'Image (PNG)']], X.format, v => up('format', v)),
      ...(X.format === 'wav' ? [] : [lab('Résolution'), seg([[720, '720p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']], X.res, v => up('res', v))]), ...(vid ? [lab('Images par seconde'), seg([24, 25, 30, 50, 60].map(f => [f, f + '']), X.fps, v => up('fps', v)), lab('Qualité'), seg([['low', 'Légère'], ['std', 'Standard'], ['high', 'Haute'], ['max', 'Maximale']], X.quality, v => up('quality', v))] : []),
      el('div', { className: 'kv', style: 'margin-top:4px' }, el('span', {}, X.format === 'wav' ? 'Mixage stéréo' : el('b', {}, `${w} × ${h}`), X.format === 'png' ? `, image à ${fmtT(S.t)}` : `, durée ${fmtT(T, false)}`), X.format !== 'png' && el('span', {}, 'environ ', el('b', {}, fmtSize(sz)))),
      el('div', { className: 'foot' }, el('button', { className: 'sec', onclick: () => dlg.close() }, 'Annuler'), el('button', { className: 'cta', id: 'goX', html: ic('download') + 'Exporter', onclick: () => runX(sz) })));
  }; d();
}
async function runX(sz) {
  if (X.format === 'png') { const [w, h] = outSize(S.P, X.res), k = mk(w, h), t = Math.min(S.t, total() - .5 / S.P.fps); const fr = new Map(); for (const { c } of layersAt(t)) if (c.kind === 'video' && mediaOf(c)) { const s = seeker(mediaOf(c)); fr.set(c.id, [await s(srcTime(c, t)), s]); } renderFrame(k.getContext('2d'), t, w, h, c => fr.get(c.id)?.[0]); fr.forEach(f => f[1].close()); k.toBlob(b => { save(b, safe() + '.png'); dlg.close(); toast('Image exportée'); }); return; }
  let handle = null; if (sz > 9e8 && window.showSaveFilePicker) try { handle = await showSaveFilePicker({ suggestedName: `${safe()}.${X.format}` }); } catch (e) { if (e.name === 'AbortError') return; }
  const ab = new AbortController(), k = mk(16, 9), bar = el('i'), pc = el('b', {}, '0 %'), left = el('span', {}, 'Préparation…'), t0 = performance.now(); dlg.oncancel = e => { e.preventDefault(); ab.abort(); };
  openD(el('h2', {}, 'Export en cours'), X.format !== 'wav' && el('div', { className: 'pv' }, k), el('div', { className: 'bar' }, bar), el('div', { className: 'kv' }, pc, left), el('p', { className: 'hint', style: 'margin-top:12px' }, 'Garde cet onglet ouvert jusqu’à la fin.'), el('div', { className: 'foot' }, el('button', { className: 'sec', onclick: () => ab.abort() }, 'Arrêter')));
  S.exporting = true; for (const r of pool.values()) r.e.pause(); let lock; try { lock = await navigator.wakeLock?.request('screen'); } catch (e) { }
  const on = p => { bar.style.width = p * 100 + '%'; pc.textContent = Math.floor(p * 100) + ' %'; document.title = `${Math.floor(p * 100)} %, export`; const s = (performance.now() - t0) / 1000; if (s > 1.5 && p > .02) { const r = s / p - s; left.textContent = r > 90 ? `encore ${Math.round(r / 60)} min` : `encore ${Math.max(1, Math.round(r))} s`; } };
  try {
    const r = X.format === 'wav' ? await exportWav(on, ab.signal) : await exportVideo({ ...X }, k, on, ab.signal, handle), n = `${safe()}.${r.ext}`, u = URL.createObjectURL(r.blob), f = new File([r.blob], n, { type: r.blob.type }), sh = !r.saved && navigator.canShare?.({ files: [f] }); window.__last = r;
    if (!r.saved && !mobile.matches) save(r.blob, n);
    openD(el('h2', {}, 'C’est exporté'), el(r.ext === 'wav' ? 'audio' : 'video', { src: u, controls: true, playsInline: true, style: 'width:100%' }), el('div', { className: 'kv', style: 'margin-top:12px' }, el('span', {}, r.info), el('b', {}, fmtSize(r.blob.size))), r.warn && el('p', { className: 'hint', style: 'margin-top:10px;color:var(--y)' }, r.warn), el('div', { className: 'foot' }, el('button', { className: 'sec', onclick: () => dlg.close() }, 'Fermer'), sh && el('button', { className: mobile.matches ? 'cta' : 'sec', html: ic('share') + (mobile.matches ? 'Enregistrer ou partager' : 'Partager'), onclick: () => navigator.share({ files: [f] }).catch(() => { }) }), !r.saved && el('button', { className: 'cta', html: ic('download') + 'Télécharger', onclick: () => save(r.blob, n) })));
  } catch (e) { if (ab.signal.aborted) { dlg.close(); toast('Export arrêté'); } else { console.error(e); openD(el('h2', {}, 'L’export a échoué'), el('p', { className: 'hint', style: 'font-size:14px' }, e.message || String(e)), el('div', { className: 'foot' }, el('button', { className: 'cta', style: 'padding:0 16px', onclick: exportDlg }, 'Changer les réglages'))); } }
  dlg.oncancel = null; document.title = 'Racord, montage vidéo'; S.exporting = false; lock?.release(); clock = performance.now(); go(S.t);
}
const MAGIC = 'RACCORD1';
function saveProject() { const used = [...S.media.values()], j = new TextEncoder().encode(JSON.stringify({ P: S.P, media: used.map(m => ({ id: m.id, name: m.name, kind: m.kind, type: m.file.type, size: m.file.size })) })), h = new Uint8Array(12); h.set(new TextEncoder().encode(MAGIC)); new DataView(h.buffer).setUint32(8, j.length); save(new Blob([h, j, ...used.map(m => m.file)]), safe() + '.racord'); }
async function clearAll() { S.playing && pause();[...pool.keys()].forEach(drop); S.media.forEach(m => { m.dead = true; dropProxy(m.id); URL.revokeObjectURL(m.url); }); S.media.clear(); S.sel.clear(); S.t = 0; H.a = []; H.i = -1; await tx('media', 'readwrite', s => s.clear()).catch(() => { }); }
async function openProject(f) {
  try { const h = await f.slice(0, 12).arrayBuffer(); if (new TextDecoder().decode(h.slice(0, 8)) !== MAGIC) throw 0; const n = new DataView(h).getUint32(8), d = JSON.parse(await f.slice(12, 12 + n).text()); await clearAll(); let o = 12 + n; toast('Ouverture du projet…', 20000); for (const r of d.media) { const b = new File([f.slice(o, o + r.size)], r.name, { type: r.type }); o += r.size; try { const m = await makeMedia(b, r); await addMedia(m); storeMedia(m); } catch (e) { console.warn(e); } } S.P = d.P; refresh(); commit(); renderLib(); fit(); toast('Projet ouvert'); } catch (e) { toast('Ce fichier n’est pas un projet Racord'); }
}
const helpDlg = () => openD(el('h2', {}, 'Raccourcis clavier'), el('div', { className: 'keys' }, [['Lecture, pause', 'Espace'], ['Couper', 'S'], ['Enlever avant', 'Q'], ['Enlever après', 'W'], ['Supprimer', 'Suppr'], ['Supprimer et combler', 'Maj Suppr'], ['Image par image', '← →'], ['Seconde par seconde', 'Maj ← →'], ['Coupe précédente, suivante', '↑ ↓'], ['Début, fin', 'Origine, Fin'], ['Annuler', 'Ctrl Z'], ['Rétablir', 'Ctrl Maj Z'], ['Copier, coller', 'Ctrl C, V'], ['Dupliquer', 'Ctrl D'], ['Tout sélectionner', 'Ctrl A'], ['Repère', 'M'], ['Aimant', 'N'], ['Combler', 'R'], ['Zoom', 'Ctrl molette'], ['Tout voir', 'Maj Z'], ['Plein écran', 'F'], ['Exporter', 'Ctrl E']].map(([a, b]) => el('div', {}, a, el('kbd', {}, b)))), el('div', { className: 'foot' }, el('button', { className: 'sec', onclick: () => dlg.close() }, 'Fermer')));

/* ---------- assemblage ---------- */
function refresh() {
  touch(); $('#empty').hidden = S.P.clips.length > 0; $('#transport').style.visibility = S.P.clips.length ? '' : 'hidden'; if (document.activeElement !== $('#pname')) $('#pname').value = S.P.name; const f = FORMATS.find(f => f[1] === S.P.w && f[2] === S.P.h), r = S.P.w / S.P.h; $('#bFormat').innerHTML = `<i style="width:${r > 1 ? 16 : 14 * r}px;height:${r > 1 ? 16 / r : 14}px"></i>${f ? f[0] : 'Libre'}`; $('#bExport').disabled = !S.P.clips.length;
  S.t = Math.min(S.t, total()); sizeView(); timeline(); inspector(); tools(); if (mobile.matches) { if (document.body.dataset.sheet === 'insp' && !S.sel.size && $('#shead b').textContent !== 'Projet') openSheet(''); dock(); } if (tab === 'trans' || tab === 'look') renderLib(); if (!S.playing) syncEls(false);
}
$('#corner').append(el('button', { title: 'Ajouter une piste vidéo', html: ic('plus') + '<span>Vidéo</span>', onclick: () => edit(() => newTrack('v')) }), el('button', { title: 'Ajouter une piste audio', html: ic('plus') + '<span>Audio</span>', onclick: () => edit(() => newTrack('a')) }));
$('#pname').onchange = e => { S.P.name = e.target.value.trim() || 'Sans titre'; e.target.value = S.P.name; commit(); }; $('#pname').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('#bFirst').onclick = () => $('#file').click(); $('#file').onchange = async e => { const f = [...e.target.files]; e.target.value = ''; const add = S.addEnd; S.addEnd = false; if (add) { const had = S.P.clips.length, ms = had ? await importFiles(f) : await importAndPlace(f); if (had && ms.length) { let a; edit(() => ms.forEach(m => { const c = append(m); a ||= c; })); S.sel.clear(); refresh(); go(a.start); } } else await importAndPlace(f); }; $('#pfile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; f && openProject(f); };
$('#bPlus').onclick = () => { S.addEnd = true; $('#file').click(); }; $('#bU').onclick = () => travel(-1); $('#bR').onclick = () => travel(1); $('#shDone').onclick = () => openSheet('');
{ let y0 = null; const h = $('#shead'); h.addEventListener('touchstart', e => y0 = e.touches[0].clientY, { passive: true }); h.addEventListener('touchmove', e => { e.preventDefault(); if (y0 != null && e.touches[0].clientY - y0 > 45) { y0 = null; openSheet(''); } }, { passive: false }); }
if (window.visualViewport) { const f = () => { const k = innerHeight - visualViewport.height - visualViewport.offsetTop, on = mobile.matches && innerHeight - visualViewport.height > 120; document.body.classList.toggle('kb', on); document.body.style.setProperty('--kb', on ? Math.max(0, k) + 'px' : '0px'); if (on) scrollTo(0, 0); }; visualViewport.addEventListener('resize', f); visualViewport.addEventListener('scroll', f); }
$('#bQual').onclick = () => { if (S.playing) pause(); S.smooth = !S.smooth; quality(); syncEls(false); S.dirty = true; }; quality(); $('#bPlay').onclick = toggle; $('#bHome').onclick = () => { go(0); sc.scrollLeft = 0; }; $('#bEnd').onclick = () => { S.playing && pause(); go(total()); head(true); }; const step = n => { S.playing && pause(); go(q(S.t + n / S.P.fps)); head(true); }; $('#bPrev').onclick = () => step(-1); $('#bNext').onclick = () => step(1);
const full = () => document.fullscreenElement ? document.exitFullscreen() : $('#stage').requestFullscreen?.(); $('#bFull').onclick = full; $('#bExport').onclick = exportDlg; $('#bHelp').onclick = helpDlg;
$('#bFormat').onclick = e => { const b = e.currentTarget.getBoundingClientRect(); menu(b.left, b.bottom + 6, FORMATS.map(([n, w, h, d]) => [w > h ? 'rectangle-horizontal' : w < h ? 'rectangle-vertical' : 'square', `${n}  ${d}`, '', () => setFormat(w, h)])); };
$('#bMenu').onclick = e => { const b = e.currentTarget.getBoundingClientRect(); menu(b.left, b.bottom + 6, [['file-plus', 'Nouveau projet', '', () => ask('Nouveau projet ?', 'Le montage en cours et ses médias seront effacés de ce navigateur. Enregistre-le d’abord si tu veux le garder.', 'Tout effacer', async () => { await clearAll(); S.P = newProject(); refresh(); commit(); renderLib(); })], ['folder-open', 'Ouvrir un projet', '', () => $('#pfile').click()], ['save', 'Enregistrer le projet', 'Ctrl S', saveProject], 0, ['keyboard', 'Raccourcis clavier', '?', helpDlg]]); };
$('#grip').onpointerdown = e => { const h = $('#tl').offsetHeight; drag(e, (v, dx, dy) => document.documentElement.style.setProperty('--tlh', clamp(h - dy, 170, innerHeight - 300) + 'px')); };
let dc = 0; addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { dc++; $('#drop').hidden = false; } }); addEventListener('dragleave', () => { if (--dc <= 0) { dc = 0; $('#drop').hidden = true; } }); addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => { e.preventDefault(); dc = 0; $('#drop').hidden = true; const f = [...e.dataTransfer?.files || []]; if (!f.length) return; if (f[0].name.match(/\.rac?cord$/)) return openProject(f[0]); const onT = e.clientY > sc.getBoundingClientRect().top, had = S.P.clips.length, t = xT(e.clientX), l = laneAt(e.clientY), ms = await importAndPlace(f); if (had && onT && ms.length) edit(() => { let at = Math.max(0, t); ms.forEach(m => { const c = fromMedia(m), ty = m.kind === 'audio' ? 'a' : 'v', tr = l?.type === ty && !l.lock ? l : freeTrack(ty, at, c.dur); S.P.clips.push(c); touch(); place(c, tr.id, at); touch(); at = end(c); }); }); });
addEventListener('paste', e => { const f = [...e.clipboardData?.files || []]; if (f.length) importAndPlace(f); });
addEventListener('keydown', e => {
  if (dlg.open || S.exporting) return; const inT = /^(TEXTAREA|SELECT)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && !/range|checkbox|color/.test(e.target.type)), c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (c && k === 's') { e.preventDefault(); return saveProject(); } if (c && k === 'e') { e.preventDefault(); return exportDlg(); } if (inT) { if (e.key === 'Escape') e.target.blur(); return; }
  const r = e.target.type === 'range' && /^arrow/.test(k); if (r) return; if (e.target.closest?.('.card') && k === 'enter') return;
  const cuts = () => [...new Set([0, ...S.P.clips.flatMap(x => [x.start, end(x)]), ...S.P.markers])].sort((a, b) => a - b);
  const m = c ? { z: () => travel(e.shiftKey ? 1 : -1), y: () => travel(1), c: act.copy, x: () => { act.copy(); act.del(); }, v: act.paste, d: act.dup, a: act.all, b: act.split } : { ' ': toggle, k: toggle, s: act.split, c: act.split, q: act.trimL, w: act.trimR, delete: () => act.del(0, e.shiftKey || S.ripple), backspace: () => act.del(0, e.shiftKey || S.ripple), arrowleft: () => step(e.shiftKey ? -S.P.fps : -1), arrowright: () => step(e.shiftKey ? S.P.fps : 1), arrowup: () => { go(cuts().filter(x => x < S.t - .01).at(-1) || 0); head(true); }, arrowdown: () => { go(cuts().find(x => x > S.t + .01) ?? total()); head(true); }, home: () => { go(0); sc.scrollLeft = 0; }, end: () => { go(total()); head(true); }, m: act.marker, n: () => { S.snap = !S.snap; tools(); }, r: () => { S.ripple = !S.ripple; tools(); }, f: full, z: () => e.shiftKey && fit(), '+': () => zoom(S.pps * 1.4), '=': () => zoom(S.pps * 1.4), '-': () => zoom(S.pps / 1.4), '?': helpDlg, escape: () => { $('#ctx').hidden = true; S.sel.clear(); refresh(); } };
  if (m[k]) { e.preventDefault(); if (e.target.tagName === 'BUTTON') e.target.blur(); m[k](); }
});
addEventListener('beforeunload', e => { if (S.exporting) e.preventDefault(); });
mobile.addEventListener('change', () => { document.body.dataset.sheet = ''; document.documentElement.style.removeProperty('--tlh'); rail(); refresh(); });
window.__racord = { sound, A, pool, S, act, go, play, pause, importAndPlace, exportVideo, exportWav, commit, refresh, X, setTrans, fit };
for (const n of ['click', 'touchend', 'keydown']) addEventListener(n, () => { if (S.exporting) return; if (unlock() && !S.playing) { syncEls(false); S.dirty = true; } }, { capture: true, passive: true });
(async () => {
  rail(); refresh(); renderLib(); await Promise.all(FONTS.flatMap(f => [document.fonts.load(`400 40px "${f}"`, 'é'), document.fonts.load(`700 40px "${f}"`, 'é')])).catch(() => { });
  await restore(); refresh(); H.a = []; H.i = -1; H.a.push(JSON.stringify(S.P)); H.i = 0; tools(); renderLib(); if (S.P.clips.length) { fit(); status('Enregistré'); } loop(); window.__ready = true;
})();
