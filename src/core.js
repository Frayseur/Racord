import * as MB from 'mediabunny';
export { MB };
export const $ = s => document.querySelector(s);
export const EPS = 1e-4;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const uid = () => Math.random().toString(36).slice(2, 10);
export const ic = n => ICONS[n] || '';
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'style') e.style.cssText = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  if (props.title && !props['aria-label'] && tag === 'button') e.setAttribute('aria-label', props.title);
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
}
export const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
export const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
let toastT;
export function toast(m, ms = 2800) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
export function fmtT(t, f = true) {
  const n = Math.round(t * S.P.fps), fps = S.P.fps, s = Math.floor(n / fps), p = x => String(x).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return (h ? h + ':' : '') + p(Math.floor(s / 60) % 60) + ':' + p(s % 60) + (f ? ':' + p(n % fps) : '');
}
export const fmtSize = b => b > 1e9 ? (b / 1e9).toFixed(2).replace('.', ',') + ' Go' : b > 1e6 ? (b / 1e6).toFixed(b > 1e7 ? 0 : 1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(b / 1e3)) + ' ko';

/* ---------- état ---------- */
export const newProject = () => ({
  v: 1, name: 'Sans titre', w: 1920, h: 1080, fps: 30, bg: '#000000', touched: false, markers: [],
  tracks: [{ id: 'v2', type: 'v' }, { id: 'v1', type: 'v' }, { id: 'a1', type: 'a' }, { id: 'a2', type: 'a' }], clips: []
});
export const S = { P: newProject(), media: new Map(), sel: new Set(), t: 0, playing: false, pps: 60, snap: true, ripple: true, dirty: true, exporting: false, smooth: true };
export const LOOK0 = { exp: 0, con: 0, sat: 0, temp: 0, tint: 0, fade: 0, vig: 0, grain: 0, hue: 0, blur: 0 };
export const CLIP0 = {
  start: 0, in: 0, dur: 3, speed: 1, pitch: true, vol: 1, mute: false, fadeIn: 0, fadeOut: 0,
  x: 0, y: 0, scale: 1, rot: 0, op: 1, fit: 'contain', flipH: false, flipV: false, cl: 0, cr: 0, ct: 0, cb: 0, radius: 0, motion: 'none', motionAmt: .15,
  ...LOOK0, key: false, keyCol: '#00d040', keySim: .28, keySoft: .1, tr: null
};
export const TEXT0 = {
  text: 'Ton titre', font: 'Anton', size: 130, bold: false, italic: false, upper: false, color: '#ffffff', align: 'center', lh: 1.1, ls: 0,
  stroke: 0, strokeCol: '#000000', shadow: .35, bgOn: false, bgCol: '#ffd23e', bgOp: 1, bgPad: .3, bgR: .12, animIn: 'fade', animOut: 'fade', animDur: .5
};
export const end = c => c.start + c.dur;
export const q = t => Math.round(t * S.P.fps) / S.P.fps;
export const clipById = id => S.P.clips.find(c => c.id === id);
export const trackById = id => S.P.tracks.find(t => t.id === id);
export const total = () => S.P.clips.reduce((m, c) => Math.max(m, end(c)), 0);
export const mediaOf = c => c.media ? S.media.get(c.media) : null;
export const isAV = c => c.kind === 'video' || c.kind === 'audio';
let byTrack = null;
export const touch = () => { byTrack = null; S.dirty = true; };
export function clipsOn(id) {
  if (!byTrack) { byTrack = new Map(); for (const c of S.P.clips) { byTrack.has(c.track) || byTrack.set(c.track, []); byTrack.get(c.track).push(c); } byTrack.forEach(a => a.sort((x, y) => x.start - y.start)); }
  return byTrack.get(id) || [];
}
export function neighbors(c) { const a = clipsOn(c.track), i = a.indexOf(c); return [a[i - 1], a[i + 1]]; }
const touching = (a, b) => a && b && Math.abs(end(a) - b.start) < .6 / S.P.fps;
export function trDur(c) { if (!c.tr) return 0; const [p] = neighbors(c); return Math.min(c.tr.dur, c.dur, touching(p, c) ? p.dur : 1e9); }
export const srcMax = c => { const m = mediaOf(c); return isAV(c) && m ? (m.dur - c.in) / c.speed : Infinity; };
export const srcTime = (c, t) => { const m = mediaOf(c); return clamp(c.in + (t - c.start) * c.speed, 0, Math.max(0, (m ? m.dur : 1e9) - .04)); };

/* clips actifs d'une piste, transition comprise */
export function trackActive(tr, t) {
  const a = clipsOn(tr.id), out = [];
  for (let i = 0; i < a.length; i++) {
    const c = a[i];
    if (t < c.start - EPS || t >= end(c) - EPS) continue;
    const d = trDur(c);
    if (d > 0 && t < c.start + d - EPS) {
      const p = clamp((t - c.start) / d, 0, 1), adj = touching(a[i - 1], c);
      if (adj) out.push({ c: a[i - 1], role: 'out', type: c.tr.type, p, over: covers(c) });
      out.push({ c, role: 'in', type: c.tr.type, p, adj });
    } else out.push({ c });
  }
  return out;
}
const covers = c => (c.kind === 'video' || c.kind === 'color' || c.kind === 'image') && c.op === 1 && c.scale >= 1 && !c.key && !c.x && !c.y && !c.rot && !c.radius && !(c.cl + c.cr + c.ct + c.cb) &&
  (c.kind === 'color' || c.fit !== 'contain' || (m => m && Math.abs(m.w / m.h - S.P.w / S.P.h) < .02)(mediaOf(c)));
export function fadeF(c, t) {
  let f = 1; const a = t - c.start, b = end(c) - t;
  if (c.fadeIn > 0) f = Math.min(f, clamp(a / c.fadeIn, 0, 1));
  if (c.fadeOut > 0) f = Math.min(f, clamp(b / c.fadeOut, 0, 1));
  return f;
}
export function gainAt(c, t) {
  if (c.mute || trackById(c.track)?.mute || t < c.start) return 0;
  let g = c.vol * fadeF(c, t); const d = trDur(c);
  if (d && t < c.start + d) g *= Math.sin((t - c.start) / d * Math.PI / 2);
  if (t >= end(c)) { const n = neighbors(c)[1]; const nd = n && touching(c, n) ? trDur(n) : 0; g *= nd ? Math.cos(clamp((t - end(c)) / nd, 0, 1) * Math.PI / 2) : 0; }
  return g;
}
export const audEnd = c => { const n = neighbors(c)[1]; return end(c) + (n && touching(c, n) ? trDur(n) : 0); };

/* ---------- transitions ---------- */
const ez = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
export const TRANS = {
  dissolve: ['Fondu enchaîné', p => ({}), p => ({ a: p })],
  black: ['Fondu au noir', p => p < .5 ? { cover: ['#000', p * 2] } : { a: 0 }, p => p < .5 ? { a: 0 } : { cover: ['#000', 2 - p * 2] }],
  flash: ['Flash blanc', p => p < .35 ? { cover: ['#fff', p / .35] } : { a: 0 }, p => p < .35 ? { a: 0 } : { cover: ['#fff', (1 - p) / .65] }],
  slideL: ['Glissé gauche', p => ({ dx: -ez(p) }), p => ({ dx: 1 - ez(p) })],
  slideR: ['Glissé droite', p => ({ dx: ez(p) }), p => ({ dx: ez(p) - 1 })],
  slideU: ['Glissé haut', p => ({ dy: -ez(p) }), p => ({ dy: 1 - ez(p) })],
  wipe: ['Volet', p => ({}), p => ({ clip: (g, w, h) => g.rect(0, 0, w * ez(p), h) })],
  splice: ['Volet diagonal', p => ({}), p => ({ clip: (g, w, h) => { const k = h * .6, x = (w + k) * ez(p); g.moveTo(-k, 0); g.lineTo(x, 0); g.lineTo(x - k, h); g.lineTo(-k, h); g.closePath(); } })],
  iris: ['Iris', p => ({}), p => ({ clip: (g, w, h) => g.arc(w / 2, h / 2, Math.hypot(w, h) / 2 * ez(p), 0, 7) })],
  blinds: ['Persiennes', p => ({}), p => ({ clip: (g, w, h) => { for (let i = 0; i < 8; i++) g.rect(w * i / 8, 0, w / 8 * ez(p) + .5, h); } })],
  zoom: ['Zoom', p => ({ s: 1 + ez(p) * 1.4, a: 1 - Math.max(0, p * 2 - 1) }), p => ({ s: .6 + .4 * ez(p), a: clamp(p * 2 - .6, 0, 1) })],
  spin: ['Rotation', p => p < .5 ? { rot: ez(p) * 90, s: 1 + p * 1.6 } : { a: 0 }, p => p < .5 ? { a: 0 } : { rot: (ez(p) - 1) * 90, s: 1 + (1 - p) * 1.6 }]
};
export function modOf(l) {
  if (!l.role) return null;
  const T = TRANS[l.type] || TRANS.dissolve;
  if (l.role === 'in') return T[2](l.p);
  const m = T[1](l.p); if ((l.type === 'dissolve') && !l.over) m.a = 1 - l.p; return m;
}
export function withMod(g, mod, W, H, draw) {
  if (mod && mod.a === 0) return;
  g.save();
  if (mod) {
    if (mod.clip) { g.beginPath(); mod.clip(g, W, H); g.clip(); }
    if (mod.dx || mod.dy) g.translate((mod.dx || 0) * W, (mod.dy || 0) * H);
    if (mod.s || mod.rot) { g.translate(W / 2, H / 2); g.rotate((mod.rot || 0) * Math.PI / 180); g.scale(mod.s || 1, mod.s || 1); g.translate(-W / 2, -H / 2); }
  }
  draw(mod && mod.a != null ? mod.a : 1);
  g.restore();
  if (mod && mod.cover) { g.save(); g.globalAlpha = clamp(mod.cover[1], 0, 1); g.fillStyle = mod.cover[0]; g.fillRect(0, 0, W, H); g.restore(); }
}

/* ---------- étalonnage GPU ---------- */
export const FX = {
  init() {
    if (this.tried) return this.gl; this.tried = true;
    const cv = this.cv = mk(16, 16), gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `precision highp float;varying vec2 v;uniform sampler2D s;uniform vec2 asp;
uniform float exp_,con,sat,temp,tint,fade,vig,grain,hue,blur,seed,keyOn,sim,soft;uniform vec3 key;
vec2 cc(vec3 c){return vec2(-.169*c.r-.331*c.g+.5*c.b,.5*c.r-.419*c.g-.081*c.b);}
float rnd(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031+seed);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec4 tk(vec2 p){vec4 c=texture2D(s,clamp(p,0.,1.));if(keyOn>.5){float d=distance(cc(c.rgb),cc(key));c.a*=smoothstep(sim,sim+soft+.001,d);
if(key.g>=key.r&&key.g>=key.b)c.g=min(c.g,max(c.r,c.b)*1.04);else if(key.b>=key.r)c.b=min(c.b,max(c.r,c.g)*1.04);}return c;}
void main(){vec4 c;
if(blur>0.){vec4 t=vec4(0.);float w=0.;for(int i=0;i<56;i++){float f=float(i)+.5;float r=sqrt(f/56.);float a=f*2.399963;float k=exp(-2.2*r*r);vec4 m=tk(v+vec2(cos(a),sin(a))*r*blur*asp);t+=vec4(m.rgb*m.a,m.a)*k;w+=k;}c=t/w;c.rgb/=max(c.a,.0001);}
else c=tk(v);
vec3 r=c.rgb*exp2(exp_);
r*=vec3(1.+.28*temp+.1*tint,1.-.16*tint+.03*temp,1.-.28*temp+.1*tint);
r=(r-.5)*(1.+con)+.5;
float l=dot(r,vec3(.2126,.7152,.0722));r=mix(vec3(l),r,1.+sat);
if(hue!=0.){float C=cos(hue),N=sin(hue);vec3 k=vec3(.57735);r=r*C+cross(k,r)*N+k*dot(k,r)*(1.-C);}
r=mix(r,r*.78+.13,fade);
vec2 d=(v-.5)*1.42;r*=1.-vig*smoothstep(.25,1.15,dot(d,d)*1.05+.12);
if(grain>0.)r+=(rnd(floor(v/asp*620.))-.5)*.28*grain;
gl_FragColor=vec4(clamp(r,0.,1.)*c.a,c.a);}`));
    gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'a'); const al = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, w] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
    this.u = {}; for (const n of ['asp', 'exp_', 'con', 'sat', 'temp', 'tint', 'fade', 'vig', 'grain', 'hue', 'blur', 'seed', 'keyOn', 'sim', 'soft', 'key']) this.u[n] = gl.getUniformLocation(p, n);
    cv.addEventListener('webglcontextlost', () => { this.gl = null; this.tried = false; });
    return this.gl = gl;
  },
  active: c => c.key || Object.keys(LOOK0).some(k => c[k]),
  run(src, w, h, c, t) {
    let gl; try { gl = this.init(); } catch (e) { console.warn(e); this.gl = null; }
    if (!gl) return src;
    const cv = this.cv, u = this.u; w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    const m = Math.min(w, h), f = (n, x) => gl.uniform1f(u[n], x);
    gl.uniform2f(u.asp, m / w, m / h);
    f('exp_', c.exp); f('con', c.con); f('sat', c.sat); f('temp', c.temp); f('tint', c.tint); f('fade', c.fade); f('vig', c.vig); f('grain', c.grain); f('hue', c.hue * Math.PI / 180); f('blur', c.blur * .09); f('seed', (Math.round(t * S.P.fps) % 97) * .0131);
    f('keyOn', c.key ? 1 : 0); f('sim', c.keySim * .6); f('soft', c.keySoft * .6);
    const n = parseInt((c.keyCol || '#00ff00').slice(1), 16); gl.uniform3f(u.key, (n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255);
    gl.drawArrays(gl.TRIANGLES, 0, 3); return cv;
  }
};

/* ---------- texte ---------- */
export function textLayout(g, c, W, H) {
  const u = Math.min(W, H) / 1080, fs = Math.max(1, c.size * u);
  const heavy = c.font === 'Archivo Variable';
  g.font = `${c.italic ? 'italic ' : ''}${c.bold ? (heavy ? 850 : 700) : 400} ${fs}px "${c.font}", sans-serif`;
  if ('letterSpacing' in g) g.letterSpacing = (c.ls * fs) + 'px';
  const src = (c.upper ? c.text.toUpperCase() : c.text), max = W * .92, lines = [];
  for (const para of src.split('\n')) {
    let cur = ''; for (const w of para.split(' ')) { const n = cur ? cur + ' ' + w : w; if (cur && g.measureText(n).width > max) { lines.push(cur); cur = w; } else cur = n; } lines.push(cur);
  }
  const ws = lines.map(l => g.measureText(l).width), lh = fs * c.lh, pad = c.bgOn ? c.bgPad * fs : fs * .08;
  const w = Math.max(...ws, fs * .3), h = lh * lines.length;
  return { lines, ws, lh, fs, w, h, bw: w + pad * 2.4, bh: h + pad * 1.4 };
}
const eo = p => 1 - Math.pow(1 - p, 3), back = p => 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2);
export const TANIM = { none: 'Aucune', fade: 'Fondu', up: 'Montée', pop: 'Pop', type: 'Machine à écrire', words: 'Mot par mot', slide: 'Glissé', stretch: 'Étirement' };
function drawText(g, c, t, W, H, alpha) {
  const L = textLayout(g, c, W, H), chars = L.lines.join('').length, words = L.lines.join(' ').split(' ').length;
  const d = Math.min(c.animDur, c.dur / 2) || .001, a = c.animIn === 'none' ? 1 : clamp((t - c.start) / d, 0, 1), b = c.animOut === 'none' ? 1 : clamp((end(c) - t) / d, 0, 1);
  const inn = a < 1, k = inn ? a : b, an = inn ? c.animIn : b < 1 ? c.animOut : 'none';
  if (an === 'fade') alpha *= k;
  if (an === 'up') { alpha *= k; g.translate(0, (1 - eo(k)) * L.fs * (inn ? .7 : -.7)); }
  if (an === 'slide') { alpha *= Math.min(1, k * 2); g.translate((1 - eo(k)) * W * (inn ? -.25 : .25), 0); }
  if (an === 'pop') { alpha *= Math.min(1, k * 3); const s = Math.max(.001, back(k)); g.scale(s, s); }
  if (an === 'stretch') { alpha *= Math.min(1, k * 2); g.scale(1 + (1 - eo(k)) * .6, Math.max(.01, eo(k))); }
  g.globalAlpha = alpha; g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
  if (c.bgOn) { g.save(); g.globalAlpha = alpha * c.bgOp; g.fillStyle = c.bgCol; g.beginPath(); g.roundRect(-L.bw / 2, -L.bh / 2, L.bw, L.bh, Math.min(L.bw, L.bh) / 2 * clamp(c.bgR * 2, 0, 1)); g.fill(); g.restore(); }
  let ci = 0, wi = 0; const vis = an === 'type' ? Math.round(chars * k) : 1e9;
  L.lines.forEach((ln, i) => {
    let x = c.align === 'left' ? -L.w / 2 : c.align === 'right' ? L.w / 2 - L.ws[i] : -L.ws[i] / 2; const y = -L.h / 2 + L.lh * (i + .5) + L.fs * .03;
    const put = (s, px, py, al) => {
      if (!s || al <= 0) return; g.globalAlpha = alpha * al; g.save();
      if (c.shadow) { g.shadowColor = `rgba(0,0,0,${clamp(c.shadow * 1.4, 0, 1)})`; g.shadowBlur = L.fs * .18; g.shadowOffsetY = L.fs * .035; }
      if (c.stroke) { g.strokeStyle = c.strokeCol; g.lineWidth = c.stroke * L.fs * .3; g.strokeText(s, px, py); g.shadowColor = 'transparent'; }
      g.fillStyle = c.color; g.fillText(s, px, py); g.restore();
    };
    if (an === 'words') {
      let acc = ''; for (const w of ln.split(' ')) { const st = wi / words * .7, p = clamp((k - st) / .3, 0, 1); put(w, x + g.measureText(acc).width, y + (1 - eo(p)) * L.fs * .3, p); acc += w + ' '; wi++; }
    } else { put(ln.slice(0, Math.max(0, vis - ci)), x, y, 1); ci += ln.length; }
  });
}

/* ---------- composition ---------- */
export function geom(g, c, sw, sh, W, H) {
  if (c.kind === 'text') { g.save(); const L = textLayout(g, c, W, H); g.restore(); return { cx: W / 2 + c.x * W, cy: H / 2 + c.y * H, w: L.bw * c.scale, h: L.bh * c.scale, k: c.scale }; }
  const cw = sw * Math.max(.02, 1 - c.cl - c.cr), ch = sh * Math.max(.02, 1 - c.ct - c.cb);
  let kx = c.fit === 'cover' ? Math.max(W / cw, H / ch) : Math.min(W / cw, H / ch), ky = kx;
  if (c.fit === 'stretch' || c.kind === 'color') { kx = W / cw; ky = H / ch; }
  return { cx: W / 2 + c.x * W, cy: H / 2 + c.y * H, w: cw * kx * c.scale, h: ch * ky * c.scale, sx: sw * c.cl, sy: sh * c.ct, cw, ch };
}
export const srcSize = s => [s.videoWidth || s.naturalWidth || s.displayWidth || s.width || 1, s.videoHeight || s.naturalHeight || s.displayHeight || s.height || 1];
const tiny = mk(48, 27);
export function drawLayer(g, l, t, src, W, H) {
  const c = l.c;
  withMod(g, modOf(l), W, H, ma => {
    let al = ma * c.op * (l.role === 'out' && t >= end(c) ? 1 : fadeF(c, t));
    if (al <= 0) return;
    if (c.kind === 'text') { g.translate(W / 2 + c.x * W, H / 2 + c.y * H); g.rotate(c.rot * Math.PI / 180); g.scale(c.scale, c.scale); drawText(g, c, t, W, H, al); return; }
    let sw = 160, sh = 90;
    if (c.kind !== 'color') { if (!src) return; [sw, sh] = srcSize(src); }
    const G = geom(g, c, sw, sh, W, H), u = clamp((t - c.start) / c.dur, 0, 1.2), A = c.motionAmt;
    g.globalAlpha = al; g.imageSmoothingQuality = 'high';
    if (c.fit === 'blur' && c.kind !== 'color') {
      const tg = tiny.getContext('2d'), z = Math.max(48 / sw, 27 / sh) * 1.1; tg.drawImage(src, 24 - sw * z / 2, 13.5 - sh * z / 2, sw * z, sh * z);
      g.drawImage(tiny, 0, 0, 48, 27, -W * .04, -H * .04, W * 1.08, H * 1.08); g.fillStyle = '#0005'; g.fillRect(0, 0, W, H);
    }
    g.translate(G.cx, G.cy); g.rotate(c.rot * Math.PI / 180);
    let mw = G.w, mh = G.h;
    if (c.motion !== 'none') { // mouvement à l'intérieur du cadre
      g.beginPath(); g.rect(-mw / 2, -mh / 2, mw, mh); if (covers(c) || c.fit === 'cover') { g.clip(); }
      const s = c.motion === 'in' ? 1 + A * u : c.motion === 'out' ? 1 + A * (1 - Math.min(1, u)) : 1 + A; g.scale(s, s);
      if (c.motion === 'left') g.translate(mw * A / 2 * (1 - 2 * u) / s, 0); if (c.motion === 'right') g.translate(mw * A / 2 * (2 * u - 1) / s, 0);
    }
    g.scale(c.flipH ? -1 : 1, c.flipV ? -1 : 1);
    if (c.radius) { g.beginPath(); g.roundRect(-mw / 2, -mh / 2, mw, mh, c.radius * Math.min(mw, mh) / 2); g.clip(); }
    if (c.kind === 'color') { g.fillStyle = c.color; if (c.color2) { const gr = g.createLinearGradient(0, -mh / 2, 0, mh / 2); gr.addColorStop(0, c.color); gr.addColorStop(1, c.color2); g.fillStyle = gr; } g.fillRect(-mw / 2, -mh / 2, mw, mh); return; }
    let { sx, sy, cw, ch } = G;
    if (FX.active(c)) {
      const z = Math.min(1, Math.max(mw / cw, mh / ch) * 1.05, 3840 / Math.max(sw, sh)), out = FX.run(src, sw * z, sh * z, c, t);
      if (out !== src) { const rx = out.width / sw, ry = out.height / sh; sx *= rx; cw *= rx; sy *= ry; ch *= ry; src = out; }
    }
    g.drawImage(src, sx, sy, cw, ch, -mw / 2, -mh / 2, mw, mh);
  });
}
export function layersAt(t) { const o = []; for (let i = S.P.tracks.length - 1; i >= 0; i--) { const tr = S.P.tracks[i]; if (tr.type === 'v' && !tr.hide) o.push(...trackActive(tr, t)); } return o; }
export function renderFrame(g, t, W, H, getSrc) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = S.P.bg; g.fillRect(0, 0, W, H);
  for (const l of layersAt(t)) drawLayer(g, l, t, l.c.kind === 'image' ? mediaOf(l.c)?.img : l.c.kind === 'video' ? getSrc(l.c, t) : null, W, H);
}
