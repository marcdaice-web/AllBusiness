// Composition des deux visuels demandés (29/10) — sortie JPEG, aucun logiciel externe :
//  1) photo-client-telephone.jpg : téléphone dont l'écran (chroma key vert détecté par analyse
//     de pixels) est remplacé par une maquette ALL BUSINESS « recherche d'un prestataire ».
//  2) photo-vendeur-boutique.jpg : femme dans sa boutique (assiettes/vaisselle visibles) avec
//     un arrière-plan légèrement flouté (calque flouté masqué au centre, net sur le sujet).
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const OUT = path.resolve(HERE, '..', 'frontend', 'public', 'img');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const b64 = (p) => fs.readFileSync(path.join(HERE, p)).toString('base64');

const screenMarkup = (s) => `
<div class="screen" style="font-size:${(s.h * 0.036).toFixed(2)}px">
  <div class="bar">
    <div class="logo"><span class="mark">AB</span><span class="name">ALL BUSINESS</span></div>
    <div class="search"><span class="mag">⌕</span>Rechercher un prestataire</div>
  </div>
  <div class="list">
    <div class="row"><span class="av a1">JM</span>
      <span class="who"><b>Jean M.</b><i>Électricien · Brazzaville</i></span><span class="cta">Voir</span></div>
    <div class="row"><span class="av a2">AK</span>
      <span class="who"><b>Aline K.</b><i>Plombière · Talangaï</i></span><span class="cta">Voir</span></div>
    <div class="row"><span class="av a3">PM</span>
      <span class="who"><b>Patrick M.</b><i>Menuisier · Moungali</i></span><span class="cta">Voir</span></div>
    <div class="row"><span class="av a4">SB</span>
      <span class="who"><b>Sarah B.</b><i>Coiffeuse · Bacongo</i></span><span class="cta">Voir</span></div>
  </div>
  <div class="tabbar"><span class="on">Accueil</span><span>Demandes</span><span>Messages</span><span>Profil</span></div>
</div>`;

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
body{background:#222}
img{display:block}
.screen{position:absolute;overflow:hidden;background:#fff;color:#101d2c;
  display:flex;flex-direction:column;border-radius:1.2em;font-family:Arial,Helvetica,sans-serif}
.screen .bar{background:#101d2c;color:#fff;padding:1.6em 1.2em 1.2em}
.logo{display:flex;align-items:center;gap:.6em;font-weight:800;letter-spacing:.06em}
.mark{background:#127a4f;color:#fff;border-radius:.35em;padding:.15em .35em;font-size:.9em}
.name{font-size:1em}
.search{margin-top:1.1em;background:#fff;color:#5b6b7f;border-radius:2em;
  padding:.75em 1em;font-size:.95em;display:flex;align-items:center;gap:.5em}
.mag{color:#127a4f;font-size:1.2em;line-height:1}
.list{padding:.9em .8em;display:flex;flex-direction:column;gap:.75em;flex:1;background:#f5f7fa}
.row{display:flex;align-items:center;gap:.7em;background:#fff;border:1px solid #e6eaef;
  border-radius:.8em;padding:.7em .75em}
.av{width:2.6em;height:2.6em;border-radius:50%;display:grid;place-items:center;
  color:#fff;font-weight:700;font-size:.8em;flex:none}
.a1{background:#127a4f}.a2{background:#1f8a70}.a3{background:#22374f}.a4{background:#c9a24d}
.who{display:flex;flex-direction:column;flex:1;min-width:0}
.who b{font-size:.95em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.who i{font-style:normal;font-size:.78em;color:#5b6b7f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cta{background:#eaf4ef;color:#0d5c3c;border:1px solid #127a4f;border-radius:2em;
  padding:.3em .8em;font-size:.75em;font-weight:700}
.tabbar{display:flex;justify-content:space-between;padding:.9em 1em .6em;
  background:#fff;border-top:1px solid #e6eaef;font-size:.7em;color:#5b6b7f}
.tabbar .on{color:#127a4f;font-weight:700}
`;

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1300, height: 2000, deviceScaleFactor: 1 });

  /* ---------- 1) TÉLÉPHONE : remplacement de l'écran vert ---------- */
  await page.setContent(
    `<style>${CSS}</style><img id="src" src="data:image/jpeg;base64,${b64('phone-full.jpg')}">`,
    { waitUntil: 'load' },
  );
  await page.waitForSelector('#src');

  const box = await page.evaluate(() => {
    const img = document.getElementById('src');
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const i = (y * width + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (g > 130 && g > r + 45 && g > b + 45) {
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    const rect = img.getBoundingClientRect();
    return {
      natural: { w: img.naturalWidth, h: img.naturalHeight },
      scale: rect.width / img.naturalWidth,
      green: { x0, y0, x1, y1 },
    };
  });

  const s = box.scale;
  const gx = box.green.x0 * s, gy = box.green.y0 * s;
  const gw = (box.green.x1 - box.green.x0) * s, gh = (box.green.y1 - box.green.y0) * s;

  await page.evaluate(
    ({ gx, gy, gw, gh, html }) => {
      const holder = document.createElement('div');
      holder.innerHTML = html;
      const screen = holder.firstElementChild;
      screen.style.left = `${gx}px`;
      screen.style.top = `${gy}px`;
      screen.style.width = `${gw}px`;
      screen.style.height = `${gh}px`;
      screen.style.fontSize = `${gh * 0.036}px`;
      document.body.appendChild(screen);
    },
    { gx, gy, gw, gh, html: screenMarkup({ h: gh / s }) },
  );

  // Recadrage centré sur l'écran (format 3:2) : la vignette du site voit toujours l'écran.
  const imgH = box.natural.h * s;
  const imgW = box.natural.w * s;
  let clipH = Math.min(imgH, Math.max(gh * 1.75, 420));
  let clipW = clipH * 1.5;
  if (clipW > imgW) { clipW = imgW; clipH = clipW / 1.5; }
  let cx = Math.min(Math.max(gx + gw / 2 - clipW / 2, 0), imgW - clipW);
  let cy = Math.min(Math.max(gy + gh / 2 - clipH / 2, 0), imgH - clipH);

  const shot1 = await page.screenshot({
    type: 'jpeg', quality: 92, clip: { x: cx, y: cy, width: clipW, height: clipH },
  });
  fs.writeFileSync(path.join(OUT, 'photo-client-telephone.jpg'), shot1);
  console.log('1) photo-client-telephone.jpg', `${Math.round(clipW)}x${Math.round(clipH)}`,
    'écran vert:', JSON.stringify(box.green));

  /* ---------- 2) VENDEUSE : fond légèrement flouté ---------- */
  await page.setContent(
    `<style>${CSS}
      .wrap{position:relative;overflow:hidden}
      .wrap .sharp{position:relative;z-index:1}
      .wrap .soft{position:absolute;inset:0;z-index:2;filter:blur(6px);transform:scale(1.03);
        -webkit-mask-image:radial-gradient(ellipse 95% 85% at 50% 78%, rgba(0,0,0,0) 55%, rgba(0,0,0,1) 100%);
        mask-image:radial-gradient(ellipse 95% 85% at 50% 78%, rgba(0,0,0,0) 55%, rgba(0,0,0,1) 100%);}
     </style>
     <div class="wrap">
       <img class="sharp" id="shop" src="data:image/jpeg;base64,${b64('shop-full.jpg')}">
       <img class="soft" src="data:image/jpeg;base64,${b64('shop-full.jpg')}">
     </div>`,
    { waitUntil: 'load' },
  );
  await page.waitForSelector('#shop');
  const shopRect = await page.evaluate(() => {
    const el = document.getElementById('shop');
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  });
  await page.setViewport({ width: shopRect.w + 20, height: shopRect.h + 20, deviceScaleFactor: 1 });
  const shot2 = await page.screenshot({
    type: 'jpeg', quality: 92,
    clip: { x: 0, y: 0, width: shopRect.w, height: shopRect.h },
  });
  fs.writeFileSync(path.join(OUT, 'photo-vendeur-boutique.jpg'), shot2);
  console.log('2) photo-vendeur-boutique.jpg', `${shopRect.w}x${shopRect.h}`);

  await browser.close();
})().catch((e) => { console.error('ERREUR:', e.stack || e.message); process.exit(1); });
