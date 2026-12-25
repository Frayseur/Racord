import fs from 'fs'; import { build } from 'esbuild';
const R = f => fs.readFileSync(f, 'utf8'), src = ['core', 'media', 'export', 'app'].map(f => R(`src/${f}.js`)).join('') + R('src/index.html');
const names = new Set([...src.matchAll(/<!--i:([\w-]+)-->/g)].map(m => m[1]));
for (const n of fs.readdirSync('node_modules/lucide-static/icons')) { const k = n.replace('.svg', ''); if (new RegExp(`['"]${k}['"]`).test(src)) names.add(k); }
const svg = n => { const f = `node_modules/lucide-static/icons/${n}.svg`; if (!fs.existsSync(f)) throw Error('icône ' + n); return R(f).replace(/<!--.*?-->/gs, '').replace(/\s*class="[^"]*"/, '').replace(/(width|height)="24"/g, '').replace('<svg', '<svg aria-hidden="true"').replace(/\s+/g, ' ').trim(); };
const icons = Object.fromEntries([...names].map(n => [n, svg(n)]));
for (const m of src.matchAll(/(?:ic\(|b\(|\[|tg\('\w+', |, )'([a-z0-9]+(?:-[a-z0-9]+)+)'/g)) if (!icons[m[1]]) console.log('? icône', m[1]);
const b = await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, define: { ICONS: JSON.stringify(icons) }, legalComments: 'none' });
const js = b.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'), F = (fam, file, w, st = '') => `@font-face{font-family:"${fam}";font-weight:${w};${st}font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync('node_modules/' + file).toString('base64')}) format("woff2")}`;
const fs2 = (p, w) => `@fontsource/${p}/files/${p}-latin-${w}-normal.woff2`;
const fonts = [F('Archivo Variable', '@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2', '100 900', 'font-stretch:62% 125%;'), F('Anton', fs2('anton', 400), 400), F('Bebas Neue', fs2('bebas-neue', 400), 400), F('DM Serif Display', fs2('dm-serif-display', 400), 400), ...['cinzel', 'caveat', 'courier-prime'].flatMap(p => [400, 700].map(w => F({ cinzel: 'Cinzel', caveat: 'Caveat', 'courier-prime': 'Courier Prime' }[p], fs2(p, w), w)))].join('\n');
let h = R('src/index.html').replace(/<!--i:([\w-]+)-->/g, (_, n) => icons[n]); const put = (k, v) => { h = h.split(k).join(v); }; put('/*FONTS*/', fonts); put('/*CSS*/', R('src/style.css'));
const i = h.lastIndexOf('/*JS*/'); h = h.slice(0, i) + '/* Racord. Contient Mediabunny (MPL-2.0, mediabunny.dev), icônes Lucide (ISC), polices sous licence OFL. */\n' + js + h.slice(i + 6);
fs.writeFileSync('index.html', h); console.log((h.length / 1e6).toFixed(2) + ' Mo');
