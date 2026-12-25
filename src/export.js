import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { MB, S, EPS, clamp, mk, clipsOn, layersAt, renderFrame, mediaOf, srcTime, total, isAV, audEnd, gainAt, breathe, trackById } from './core.js';
import { decodeAll, seeker } from './media.js';
export const SR = 48000;
/* étirement temporel (WSOLA) : change la vitesse en gardant la tonalité */
export function stretch(chs, rate, speed) {
  const n = chs[0].length, out = Math.floor(n / speed), ov = Math.round(rate * .012), seq = Math.round(rate * .07), hop = seq - ov, sk = Math.round(rate * .015);
  const res = chs.map(() => new Float32Array(out + seq)), mono = chs.length > 1 ? chs[0].map((v, i) => v + chs[1][i]) : chs[0];
  let prev = 0;
  for (let k = 0, o = 0; o < out; k++, o += hop) {
    let p = Math.round(k * hop * speed);
    if (k) {
      const ref = prev + hop; let best = -1e9, bp = p;
      for (let d = -sk; d <= sk; d += 4) { const s = p + d; if (s < 0 || s + ov >= n || ref + ov >= n) continue; let x = 0, e = 1e-6; for (let i = 0; i < ov; i += 4) { x += mono[ref + i] * mono[s + i]; e += mono[s + i] ** 2; } x /= Math.sqrt(e); if (x > best) { best = x; bp = s; } }
      p = bp;
    }
    for (let c = 0; c < chs.length; c++) { const s = chs[c], r = res[c]; for (let i = 0; i < seq; i++) { const v = s[p + i] || 0; if (k && i < ov) { const f = i / ov; r[o + i] = r[o + i] * (1 - f) + v * f; } else r[o + i] = v; } }
    prev = p;
  }
  return res;
}
async function readRange(m, a, b) {
  a = Math.max(0, a); let rate, L, R;
  const put = (buf, ts) => {
    if (!L) { rate = buf.sampleRate; const n = Math.ceil((b - a) * rate) + 2; L = new Float32Array(n); R = new Float32Array(n); }
    const o = Math.round((ts - a) * rate), nc = buf.numberOfChannels, i0 = Math.max(0, -o), i1 = Math.min(buf.length, L.length - o); if (i1 <= i0) return;
    const l = buf.getChannelData(0), r = nc > 1 ? buf.getChannelData(1) : l; L.set(l.subarray(i0, i1), o + i0); R.set(r.subarray(i0, i1), o + i0);
    if (nc >= 3) { const c = buf.getChannelData(2); for (let i = i0; i < i1; i++) { L[o + i] += c[i] * .7; R[o + i] += c[i] * .7; } }
  };
  if (m.at) for await (const w of new MB.AudioBufferSink(m.at).buffers(Math.max(0, a - .12), b)) put(w.buffer, w.timestamp);
  else put(await decodeAll(m), 0);
  return L ? { ch: [L, R], rate, t0: a } : null;
}
export const audible = () => S.P.clips.filter(c => { const m = mediaOf(c); return isAV(c) && m && (m.audio || m.kind === 'audio') && !c.mute && c.vol > 0 && !trackById(c.track)?.mute; });
const cache = new Map(); // sons étirés, gardés d'une lecture à l'autre
export function mixer() {
  return async (t0, n) => {
    const out = [new Float32Array(n), new Float32Array(n)], t1 = t0 + n / SR;
    for (const c of audible()) {
      const e = audEnd(c); if (c.start >= t1 || e <= t0) continue;
      const m = mediaOf(c), a = Math.max(t0, c.start), b = Math.min(t1, e); let buf, base, k;
      try {
        if (Math.abs(c.speed - 1) < 1e-3 || !c.pitch) { const s = c.in + (a - c.start) * c.speed; if (s >= m.dur) continue; buf = await readRange(m, s - .01, Math.min(m.dur, c.in + (b - c.start) * c.speed) + .01); if (!buf) continue; base = t => c.in + (t - c.start) * c.speed - buf.t0; k = c.speed; }
        else {
          const key = [c.id, c.media, c.in, c.speed, e - c.start].join(); buf = cache.get(key);
          if (!buf) { const r = await readRange(m, c.in, Math.min(m.dur, c.in + (e - c.start) * c.speed)); if (!r) continue; await breathe(); buf = { ch: stretch(r.ch, r.rate, c.speed), rate: r.rate }; cache.set(key, buf); if (cache.size > 6) cache.delete(cache.keys().next().value); }
          base = t => t - c.start; k = 1;
        }
      } catch (err) { console.warn('audio', err); continue; }
      const i0 = Math.round((a - t0) * SR), i1 = Math.min(n, Math.round((b - t0) * SR)), step = k * buf.rate / SR, pos0 = base(t0 + i0 / SR) * buf.rate, B = 128;
      for (let i = i0; i < i1; i += B) {
        const g0 = gainAt(c, t0 + i / SR + 1e-7), je = Math.min(i1, i + B), g1 = gainAt(c, t0 + je / SR - 1e-7), dg = (g1 - g0) / (je - i);
        for (let z = 0; z < 2; z++) {
          const s = buf.ch[z], o = out[z];
          for (let j = i; j < je; j++) {
            const p = pos0 + (j - i0) * step, x = Math.floor(p + 1e-6), f = p - x, g = g0 + dg * (j - i); let v;
            if (f < 1e-3) v = s[x] || 0; else { const y0 = s[x - 1] || 0, y1 = s[x] || 0, y2 = s[x + 1] || 0, y3 = s[x + 2] || 0; v = y1 + .5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0))); }
            o[j] += v * g;
          }
        }
      }
    }
    for (const o of out) for (let i = 0; i < n; i++) { const v = o[i], a = Math.abs(v); if (a > .9) o[i] = Math.sign(v) * (.9 + .1 * Math.tanh((a - .9) / .1)); }
    return out;
  };
}
export function wavBlob(ch, sr = SR) {
  const n = ch[0].length, nc = ch.length, v = new DataView(new ArrayBuffer(44 + n * nc * 2)), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * nc * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nc, true); v.setUint32(24, sr, true); v.setUint32(28, sr * nc * 2, true); v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * nc * 2, true);
  let o = 44; for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++, o += 2) v.setInt16(o, clamp(ch[c][i], -1, 1) * 32767, true);
  return new Blob([v], { type: 'audio/wav' });
}
export const BPP = { low: .045, std: .09, high: .15, max: .26 };
export const outSize = (P, res) => { const k = res / Math.min(P.w, P.h), e = x => Math.round(x * k / 2) * 2; return [e(P.w), e(P.h)]; };
export const bitrateOf = (o, w, h) => Math.round(w * h * Math.min(o.fps, 60) ** .85 * 30 ** .15 * BPP[o.quality]);
function feed(c, times, W, H) {
  const m = mediaOf(c); let it, sk, i = 0;
  return {
    async next() {
      const k = i++;
      if (m.vt && !sk) try {
        if (!it) { const z = Math.min(1, Math.max(W / m.w, H / m.h) * Math.max(1, c.scale) * 1.5); it = new MB.CanvasSink(m.vt, { width: Math.round(m.w * z), height: Math.round(m.h * z), fit: 'fill', alpha: /webm/.test(m.file.type), poolSize: 3 }).canvasesAtTimestamps(times.map(t => Math.max(t, m.first || 0))); }
        const r = await it.next(); if (r.value) return r.value.canvas; if (r.done) throw Error('fin');
        return null;
      } catch (e) { console.warn('décodage de secours', e); }
      sk ||= seeker(m); return sk(times[k]);
    },
    done: () => i >= times.length, close() { it?.return?.(); sk?.close(); }
  };
}
export async function exportWav(on, sig) {
  const T = total(), N = Math.ceil(T * SR), L = new Float32Array(N), R = new Float32Array(N), mix = mixer(), st = SR * 5;
  for (let o = 0; o < N; o += st) { if (sig.aborted) throw Error('stop'); const n = Math.min(st, N - o), b = await mix(o / SR, n); L.set(b[0], o); R.set(b[1], o); on((o + n) / N); await breathe(); }
  return { blob: wavBlob([L, R]), ext: 'wav', info: 'WAV 48 kHz' };
}
export async function exportVideo(o, canvas, on, sig, handle) {
  if (!('VideoEncoder' in window)) throw Error("Ce navigateur ne sait pas encoder de vidéo. Ouvre le fichier dans Chrome, Edge ou Safari récent.");
  const [W, H] = outSize(S.P, o.res), fps = o.fps, T = total(), N = Math.max(1, Math.round(T * fps)), mp4 = o.format === 'mp4', bitrate = bitrateOf(o, W, H);
  canvas.width = W; canvas.height = H; const g = canvas.getContext('2d', { alpha: false });
  const vc = await MB.getFirstEncodableVideoCodec(mp4 ? ['avc', 'hevc', 'vp9', 'av1'] : ['vp9', 'av1', 'vp8'], { width: W, height: H, bitrate });
  if (!vc) throw Error('Résolution non prise en charge par ce navigateur. Essaie en 1080p.');
  let ac = null; const hasA = audible().length > 0;
  if (hasA && mp4 && !(await MB.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: SR, bitrate: 192000 }))) try { registerAacEncoder(); } catch (e) { console.warn(e); }
  if (hasA) ac = await MB.getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus', 'pcm-s16'] : ['opus', 'vorbis'], { numberOfChannels: 2, sampleRate: SR, bitrate: 192000 });
  let target, ws; if (handle) { ws = await handle.createWritable(); target = new MB.StreamTarget(ws, { chunked: true }); } else target = new MB.BufferTarget();
  const out = new MB.Output({ target, format: mp4 ? new MB.Mp4OutputFormat({ fastStart: handle ? false : 'in-memory' }) : new MB.WebMOutputFormat() });
  const vs = new MB.CanvasSource(canvas, { codec: vc, bitrate, keyFrameInterval: 2 }); out.addVideoTrack(vs, { frameRate: fps });
  let as; if (ac) { as = new MB.AudioBufferSource({ codec: ac, ...(ac.startsWith('pcm') ? {} : { bitrate: 192000 }) }); out.addAudioTrack(as); }
  const feeds = new Map(), times = new Map();
  for (let f = 0; f < N; f++) for (const l of layersAt(f / fps)) if (l.c.kind === 'video' && mediaOf(l.c)) { times.has(l.c) || times.set(l.c, []); times.get(l.c).push(srcTime(l.c, f / fps)); }
  try {
    await out.start(); const mix = mixer(), CH = 4, AN = Math.round(N / fps * SR); let ao = 0;
    for (let f = 0; f < N; f++) {
      if (sig.aborted) throw Error('stop');
      const t = f / fps;
      while (as && ao < AN && ao / SR <= t + .5) { const n = Math.min(CH * SR, AN - ao), b = await mix(ao / SR, n), ab = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: SR }); ab.copyToChannel(b[0], 0); ab.copyToChannel(b[1], 1); await as.add(ab); ao += n; }
      const fr = new Map();
      for (const l of layersAt(t)) if (l.c.kind === 'video' && times.has(l.c)) { let d = feeds.get(l.c); if (!d) feeds.set(l.c, d = feed(l.c, times.get(l.c), W, H)); fr.set(l.c, await d.next()); }
      renderFrame(g, t, W, H, c => fr.get(c));
      await vs.add(t, 1 / fps);
      for (const [c, d] of feeds) if (d.done()) { d.close(); feeds.delete(c); }
      if (f % 4 === 0 || f === N - 1) { on((f + 1) / N, f + 1, N); await breathe(); }
    }
    await out.finalize();
  } catch (e) { feeds.forEach(d => d.close()); try { await out.cancel(); } catch (_) { } throw e; }
  const names = { avc: 'H.264', hevc: 'H.265', vp9: 'VP9', vp8: 'VP8', av1: 'AV1', aac: 'AAC', opus: 'Opus', 'pcm-s16': 'PCM', vorbis: 'Vorbis' };
  return { blob: handle ? await handle.getFile() : new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' }), saved: !!handle, ext: o.format, info: `${W} × ${H}, ${fps} i/s, ${names[vc]}${ac ? ' + ' + names[ac] : ', sans son'}`, warn: mp4 && vc !== 'avc' ? 'Ce navigateur ne propose pas le H.264 : le fichier peut ne pas s’ouvrir partout. Chrome ou Edge sur ordinateur règlent ça.' : hasA && !ac ? "Le son n'a pas pu être encodé." : mp4 && ac && ac !== 'aac' ? `Le son est en ${names[ac]} car ce navigateur n'encode pas l'AAC : certains lecteurs anciens peuvent le refuser.` : '' };
}

/* ---------- son de l'aperçu : le même mixage que l'export, programmé une seconde à l'avance ---------- */
export const sound = {
  id: 0, first: null, c0: null, nodes: new Set(),
  start(ctx, out, t) {
    this.stop(); const id = ++this.id, mix = mixer(); this.ctx = ctx; this.out = out; this.t = this.next = t; this.first = null; this.c0 = null; this.failed = false;
    const make = async n => { const b = await mix(this.next, n), a = ctx.createBuffer(2, n, SR); a.getChannelData(0).set(b[0]); a.getChannelData(1).set(b[1]); return a; };
    (async () => {
      try {
        const f = await make(SR * .5); if (id !== this.id) return; this.first = f;
        while (id === this.id && this.c0 == null) await new Promise(r => setTimeout(r, 8));
        if (id !== this.id) return; this.play(f);
        while (id === this.id && this.next < total()) { if (this.next - this.now() > 2.5) { await new Promise(r => setTimeout(r, 100)); continue; } const b = await make(SR); if (id !== this.id) return; this.play(b); }
      } catch (e) { console.warn('son', e); this.failed = true; }
    })();
  },
  play(b) { const n = this.ctx.createBufferSource(); n.buffer = b; n.connect(this.out); const at = this.c0 + this.next - this.t, late = this.ctx.currentTime - at; if (late < b.duration) n.start(Math.max(0, at), Math.max(0, late)); this.nodes.add(n); n.onended = () => { n.disconnect(); this.nodes.delete(n); }; this.next += b.duration; },
  go() { this.c0 = this.ctx.currentTime + .05; },
  now() { return this.t + (this.ctx.currentTime - this.c0); },
  stop() { this.id++; this.c0 = null; for (const n of this.nodes) { try { n.stop(); } catch (e) { } n.disconnect(); } this.nodes.clear(); }
};
