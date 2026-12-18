const { chromium } = require('playwright');
const F = 'file:///home/user/top10/node_modules/@fontsource/tajawal/files/';
const fonts = `
@font-face{font-family:T;font-weight:800;src:url(${F}tajawal-latin-800-normal.woff2)}
@font-face{font-family:T;font-weight:800;src:url(${F}tajawal-arabic-800-normal.woff2);unicode-range:U+0600-06FF,U+0660-0669}
@font-face{font-family:T;font-weight:500;src:url(${F}tajawal-arabic-500-normal.woff2);unicode-range:U+0600-06FF,U+0660-0669}
@font-face{font-family:T;font-weight:500;src:url(${F}tajawal-latin-500-normal.woff2)}
*{margin:0;box-sizing:border-box}body{font-family:T}`;
const icon = (size, k = 1) => `<style>${fonts}
.i{width:${size}px;height:${size}px;background:#55229B;display:flex;flex-direction:column;align-items:center;justify-content:center}
.w{font-weight:800;line-height:1;display:flex;align-items:baseline;gap:${size*0.01}px;letter-spacing:-${size*0.01}px}
.w .a{color:#fff;font-size:${size*0.30*k}px}.w .b{color:#EFCA34;font-size:${size*0.36*k}px}
.u{width:${size*0.34*k}px;height:${size*0.05*k}px;border-radius:${size}px;background:#EFCA34;margin-top:${size*0.05*k}px}
</style><div class="i"><div class="w"><span class="a">Top</span><span class="b">10</span></div><div class="u"></div></div>`;
const slots = [[1,'كفو',1],[2,'',0],[3,'',0],[4,'',1],[5,'',0],[6,'',0],[7,'',1],[8,'',0],[9,'',0],[10,'',1]];
const AR='٠١٢٣٤٥٦٧٨٩', ar=n=>String(n).replace(/\d/g,d=>AR[d]);
const slot = ([r, , open]) => `<div class="s ${open?'o':''}" style="grid-column:${r<=5?2:1};grid-row:${(r-1)%5+1}"><b>${ar(r)}</b><i>${open?'':'؟؟؟؟؟'}</i></div>`;
const thumb = `<style>${fonts}
.t{width:1200px;height:630px;background:#55229B;display:flex;align-items:center;justify-content:space-between;padding:0 80px;direction:ltr}
.l{display:flex;flex-direction:column;gap:18px}
.w{font-weight:800;line-height:.95;display:flex;align-items:baseline;letter-spacing:-4px}
.w .a{color:#fff;font-size:150px}.w .b{color:#EFCA34;font-size:180px}
.u{width:220px;height:16px;border-radius:9px;background:#EFCA34}
.sub{color:#E9DEFA;font-size:40px;font-weight:500;direction:rtl;text-align:left}
.g{direction:rtl;display:grid;grid-template-columns:200px 200px;grid-template-rows:repeat(5,72px);gap:12px;background:#F0EADA;padding:22px;border-radius:28px}
.s{display:flex;align-items:center;gap:12px;background:#E9E3D5;border-radius:14px;padding:0 14px}
.s b{width:42px;height:42px;border-radius:50%;background:#FBF7EE;color:#55229B;display:grid;place-items:center;font-size:24px;font-weight:800}
.s i{font-style:normal;color:#9A9184;font-size:22px;font-weight:500;letter-spacing:2px}
.s.o{background:#FBF7EE;box-shadow:0 2px 0 rgba(0,0,0,.06)}.s.o b{background:#EFCA34;color:#3A2C00;border-radius:12px}
.s.o i{width:110px;height:14px;border-radius:7px;background:#D9CFBD}
</style><div class="t"><div class="l"><div class="w"><span class="a">Top</span><span class="b">10</span></div><div class="u"></div><div class="sub">خمّن العشرة · فردي أو فرق</div></div>
<div class="g">${slots.map(slot).join('')}</div></div>`;
(async () => {
  const b = await chromium.launch();
  const shot = async (html, w, h, path, scale = 1) => {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
    require('fs').writeFileSync(path + '.html', '<!doctype html><meta charset=utf-8>' + html); await p.goto('file://' + path + '.html'); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300); console.log(path.split('/').pop(), await p.evaluate(() => [document.fonts.check('800 20px T', 'Top'), document.fonts.check('800 20px T', 'خمّن')]));
    await p.screenshot({ path, clip: { x: 0, y: 0, width: w, height: h } }); await p.close();
  };
  const D = __dirname + '/';
  await shot(icon(180), 180, 180, D + 'apple-touch-icon.png');
  await shot(icon(512), 512, 512, D + 'icon-512.png');
  await shot(icon(64), 64, 64, D + 'icon-64.png');
  await shot(icon(192), 192, 192, D + 'icon-192.png');
  // أيقونة «maskable»: النص داخل المنطقة الآمنة لأن أندرويد يقص الأطراف
  await shot(icon(512, 0.72), 512, 512, D + 'maskable-512.png');
  await shot(thumb, 1200, 630, D + 'thumb.png');
  await b.close();
})();
