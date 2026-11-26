const APP = 'http://127.0.0.1:5170';
const API = 'http://127.0.0.1:4000/api/v1';
let pass = 0;
let fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`OK   ${name}`); }
  else { fail += 1; console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Client CDP minimal ---------- */
const targets = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const page = targets.find((t) => t.type === 'page');
if (!page) throw new Error('Aucune cible Chrome');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let seq = 0;
const pending = new Map();
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
};
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return res.result?.result?.value;
};
const go = async (path, wait = 2200) => {
  await send('Page.navigate', { url: `${APP}${path}` });
  await sleep(wait);
};
const login = async (identifier) => {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password: 'allbusiness' }),
  });
  return (await r.json()).data.accessToken;
};

await send('Page.enable');
await send('Runtime.enable');

// Forcer le mode clair pour contrôler les couleurs demandées (noir + bleu).
await go('/', 1500);
await evaluate(`localStorage.setItem('ab_theme', 'light'); document.documentElement.setAttribute('data-theme', 'light');`);
await go('/', 2600);
const hero = await evaluate(`(() => {
  const h1 = document.querySelector('.public-hero__brand');
  const tag = document.querySelector('.public-hero__tagline');
  const accent = document.querySelector('.public-hero__tagline-accent');
  const eyebrow = document.querySelector('#fonctionnement .eyebrow--big');
  const secteur = document.querySelector('#secteurs');
  const labels = [...document.querySelectorAll('.eyebrow--big')].map(e => e.textContent.trim());
  return {
    h1Color: h1 ? getComputedStyle(h1).color : null,
    tagColor: tag ? getComputedStyle(tag).color : null,
    accentColor: accent ? getComputedStyle(accent).color : null,
    eyebrowColor: eyebrow ? getComputedStyle(eyebrow).color : null,
    secteurBg: secteur ? getComputedStyle(secteur).backgroundColor : null,
    labels,
  };
})()`);
check('titre principal en noir', hero.h1Color === 'rgb(15, 23, 42)', hero.h1Color);
check('phrase de présentation en noir', hero.tagColor === 'rgb(15, 23, 42)', hero.tagColor);
check('« économique » en bleu', hero.accentColor === 'rgb(37, 99, 235)', hero.accentColor);
check('intitulés de section en bleu', hero.eyebrowColor === 'rgb(30, 58, 95)', hero.eyebrowColor);
check('section Secteur d’activité sur fond blanc', hero.secteurBg === 'rgb(255, 255, 255)', hero.secteurBg);
check('intitulés exacts « Principes / Secteur d’activité / Rejoignez-nous »',
  hero.labels.includes('Principes') && hero.labels.includes("Secteur d'activité") && hero.labels.includes('Rejoignez-nous'),
  JSON.stringify(hero.labels));

const showcase = await evaluate(`(() => {
  const section = document.querySelector('#annonces');
  const cards = [...document.querySelectorAll('.showcase-card')];
  const tracks = [...document.querySelectorAll('.public-showcase__track')];
  const imgs = [...document.querySelectorAll('.showcase-card__media img')];
  const first = cards[0];
  const old = first?.querySelector('.showcase-card__old');
  return {
    exists: Boolean(section),
    cards: cards.length,
    tracks: tracks.length,
    reverse: tracks.filter(t => t.classList.contains('is-reverse')).length,
    loaded: imgs.filter(i => i.complete && i.naturalWidth > 0).length,
    product: first?.querySelector('.showcase-card__name')?.textContent,
    seller: first?.querySelector('.showcase-card__seller')?.textContent,
    oldPrice: [...document.querySelectorAll('.showcase-card__old')][0]?.textContent ?? null,
  };
})()`);
check('section des annonces présente', showcase.exists);
check('galeries verticales multiples', showcase.tracks >= 2 && showcase.tracks <= 4, `tracks=${showcase.tracks}`);
check('certaines galeries descendent (sens inverse)', showcase.reverse >= 1, `reverse=${showcase.reverse}`);
check('cartes produits affichées', showcase.cards >= 8, `cards=${showcase.cards}`);
check('images produits réellement chargées', showcase.loaded >= 8, `loaded=${showcase.loaded}`);
check('prix initial barré affiché', Boolean(showcase.oldPrice), String(showcase.oldPrice));
check('vendeur affiché', Boolean(showcase.seller), String(showcase.seller));

const modal = await evaluate(`(async () => {
  document.querySelector('.showcase-card')?.click();
  await new Promise(r => setTimeout(r, 250));
  const panel = document.querySelector('.showcase-detail');
  return panel ? panel.innerText : null;
})()`);
check('consultation d’une annonce (modale)', Boolean(modal) && /FCFA/.test(modal), modal ? modal.slice(0, 120) : 'absente');

/* ---------- 2. Sidebar client particulier ---------- */
const clientToken = await login('client.particulier@allbusiness');
await evaluate(`localStorage.setItem('ab_access_token', ${JSON.stringify(clientToken)})`);
await go('/dashboard', 2600);
const clientNav = await evaluate(`(() => {
  const links = [...document.querySelectorAll('.client-nav a')].map(a => a.textContent.trim());
  return {
    links,
    profil: links.filter(l => l.includes('Mon profil')).length,
    params: links.filter(l => l.includes('Paramètres du compte')).length,
    pub: links.some(l => /Espace promotion/i.test(l)),
    titre: document.querySelector('.client-content')?.innerText.slice(0, 120),
    raw: links.join(' | '),
  };
})()`);
console.log('     sidebar client :', clientNav.raw);
check('client : connexion et tableau de bord', Boolean(clientNav.titre), String(clientNav.titre));
check('client : « Mon profil » unique', clientNav.profil === 1, `n=${clientNav.profil}`);
check('client : « Paramètres du compte » unique', clientNav.params === 1, `n=${clientNav.params}`);
check('client : aucune fonctionnalité publicitaire', clientNav.pub === false);

await go('/prestataires', 2600);
const providers = await evaluate(`(() => {
  const cards = [...document.querySelectorAll('.provider-card')];
  const selects = [...document.querySelectorAll('.provider-filters select')];
  return {
    cards: cards.length,
    filters: selects.length,
    first: cards[0]?.innerText.slice(0, 160),
    subsectors: selects[1] ? selects[1].options.length : 0,
  };
})()`);
check('client : annuaire des prestataires affiché', providers.cards >= 1, `cards=${providers.cards}`);
check('client : filtres secteur + sous-secteur', providers.filters === 2, `selects=${providers.filters}`);
check('client : liste des sous-secteurs alimentée', providers.subsectors > 3, `n=${providers.subsectors}`);
const profileModal = await evaluate(`(async () => {
  const btn = [...document.querySelectorAll('.provider-card button')].find(b => /Voir le profil/i.test(b.textContent));
  btn?.click();
  await new Promise(r => setTimeout(r, 700));
  return document.querySelector('.provider-profile')?.innerText ?? null;
})()`);
check('client : consultation du profil prestataire', Boolean(profileModal) && /Atelier Papy|Papy|spécialit/i.test(profileModal), profileModal ? profileModal.slice(0, 120) : 'absente');

/* ---------- 3. Vendeur : formulaire et espace publicitaire ---------- */
const vendorToken = await login('vendeur@allbusiness');
await evaluate(`localStorage.setItem('ab_access_token', ${JSON.stringify(vendorToken)})`);
await go('/mes-produits', 2600);
const form = await evaluate(`(() => {
  const selects = [...document.querySelectorAll('.product-form select')];
  const ownership = selects.find(s => [...s.options].some(o => /personnellement/i.test(o.textContent)));
  const promo = [...document.querySelectorAll('.product-form input')].find(i => /promotionnel/i.test(i.closest('label')?.textContent ?? ''));
  const image = document.querySelector('.product-form input[type=file]');
  const cards = [...document.querySelectorAll('.product-card')];
  return {
    ownershipOptions: ownership ? ownership.options.length : 0,
    promo: Boolean(promo),
    image: Boolean(image),
    cards: cards.length,
    images: cards.filter(c => c.querySelector('img')).length,
    strikethrough: cards.filter(c => c.querySelector('.product-card__price-old')).length,
  };
})()`);
check('vendeur : origine du bien (3 choix)', form.ownershipOptions === 3, `n=${form.ownershipOptions}`);
check('vendeur : prix promotionnel facultatif', form.promo);
check('vendeur : téléversement d’image', form.image);
check('vendeur : publications listées avec visuels', form.cards >= 8 && form.images >= 8, `cards=${form.cards} images=${form.images}`);
check('vendeur : prix barrés + promos affichés', form.strikethrough >= 4, `n=${form.strikethrough}`);

await go('/publicites', 2600);
const pubVendor = await evaluate(`document.querySelector('.client-content')?.innerText.slice(0, 500) ?? ''`);
check('vendeur : espace promotion accessible', /Espace promotion|accès à la fonctionnalité publicitaire/i.test(pubVendor), pubVendor.slice(0, 100));
check('vendeur : accès publicitaire accordé', /Accès accordé|déposer vos annonces/i.test(pubVendor));

/* ---------- 4. Administrateur : demandes d'accès ---------- */
const adminToken = await login('admin@allbusiness');
await evaluate(`localStorage.setItem('ab_access_token', ${JSON.stringify(adminToken)})`);
await go('/publicites', 3000);
await sleep(1200);
const pubAdmin = await evaluate(`document.querySelector('.client-content')?.innerText.slice(0, 1400) ?? ''`);
check('admin : file des demandes d’accès publicitaire', /Demandes d’accès publicitaire/i.test(pubAdmin), pubAdmin.slice(0, 200));

/* ---------- 5. Agent du centre d'appels : périmètre ---------- */
const agentToken = await login('agent.centre@allbusiness');
await evaluate(`localStorage.setItem('ab_access_token', ${JSON.stringify(agentToken)})`);
await go('/dashboard', 2500);
const agentNav = await evaluate(`([...document.querySelectorAll('.client-nav a')].map(a => a.textContent.trim()))`);
check('agent centre : demandes présentes', agentNav.some((l) => /Demandes à qualifier/i.test(l)), JSON.stringify(agentNav));
check('agent centre : aucune finance', !agentNav.some((l) => /Finance|Reversement|Paiements/i.test(l)), JSON.stringify(agentNav));

/* ---------- 6. « Annuler » des formulaires d'inscription ---------- */
await go('/register?profile=individual', 2200);
const cancel = await evaluate(`(async () => {
  const btn = [...document.querySelectorAll('button')].find(b => /^Annuler$/i.test(b.textContent.trim()));
  if (!btn) return { found: false };
  btn.click();
  await new Promise(r => setTimeout(r, 1400));
  const target = document.getElementById('opportunites');
  return {
    found: true,
    path: location.pathname,
    hash: location.hash,
    top: target ? Math.round(target.getBoundingClientRect().top) : null,
    scrollY: Math.round(window.scrollY),
  };
})()`);
check('bouton « Annuler » présent sur le formulaire', cancel.found);
check('« Annuler » revient à la page de présentation', cancel.path === '/' && cancel.hash === '#opportunites', JSON.stringify(cancel));
check('« Annuler » positionne sur « Rejoignez-nous »', cancel.top !== null && Math.abs(cancel.top) < 90, `top=${cancel.top}`);

/* ---------- 7. Mobile : galeries parcourables au doigt ---------- */
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await go('/', 2600);
const mobile = await evaluate(`(() => {
  const col = document.querySelector('.public-showcase__col');
  const track = document.querySelector('.public-showcase__track');
  if (!col || !track) return { col: false };
  const before = col.scrollTop;
  col.scrollTop = 180;
  return {
    col: true,
    overflowY: getComputedStyle(col).overflowY,
    touchAction: getComputedStyle(col).touchAction,
    animation: getComputedStyle(track).animationName,
    scrollable: col.scrollHeight > col.clientHeight,
    scrolled: col.scrollTop > before,
  };
})()`);
check('mobile : colonne de galerie présente', mobile.col);
check('mobile : défilement vertical natif actif', mobile.overflowY === 'auto' && mobile.touchAction === 'pan-y', JSON.stringify(mobile));
check('mobile : contenu réellement défilable', mobile.scrollable && mobile.scrolled, JSON.stringify(mobile));
check('mobile : pas d’animation automatique', mobile.animation === 'none', mobile.animation);

console.log(`\nRésultat interface : ${pass} OK, ${fail} échec(s).`);
ws.close();
process.exit(fail ? 1 : 0);
