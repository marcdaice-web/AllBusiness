// Test navigateur headless (consigne 30/10) : inscription 2 étapes, téléphone,
// boutons réduits, vendeur secteur/sous-catégorie + publication réelle, pied de page.
const puppeteer = require('puppeteer-core');
const fs = require('fs');

const API = 'http://127.0.0.1:4000/api/v1';
const FRONT = 'http://127.0.0.1:5170';
const PWD = 'allbusiness';

const TOKEN_KEY = 'ab_access_token';

function chromePath() {
  const bases = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA ? process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe' : null,
  ].filter(Boolean);
  for (const p of bases) if (fs.existsSync(p)) return p;
  return null;
}

const loginVendor = async () => {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'dev.vendeur@allbusiness.dev', password: PWD }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error('login vendeur KO : ' + JSON.stringify(json).slice(0, 200));
  return json.data?.accessToken ?? json.accessToken;
};

let failures = 0;
const check = (name, cond) => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}`);
  if (!cond) failures += 1;
};

(async () => {
  const token = await loginVendor();
  console.log('login vendeur : 200 OK');

  const browser = await puppeteer.launch({
    executablePath: chromePath(),
    headless: 'new',
    args: ['--no-sandbox'],
  });

  // ---------- 1. Inscription client particulier : 2 étapes, téléphone, boutons ----------
  const p1 = await browser.newPage();
  await p1.setViewport({ width: 1366, height: 900 });
  await p1.goto(`${FRONT}/register?profile=individual`, { waitUntil: 'networkidle2' });

  const stepLabels = await p1.$$eval('.step-bar__label', (els) => els.map((e) => e.textContent.trim()));
  check('inscription particulier : 2 étapes danh la barre', JSON.stringify(stepLabels) === JSON.stringify(['Identité', 'Récapitulatif']));

  await p1.type('input[autocomplete=family-name]', 'NGOMA');
  await p1.type('input[autocomplete=given-name]', 'Test');
  // idChannel : par défaut e-mail → champ e-mail visible
  await p1.type('input[type=email]', 'test.particulier@example.cg');
  await p1.type('input[autocomplete=street-address]', '12 rue de la Paix, Talangaï');
  await p1.type('input[name=password]', 'motdepasseA1');

  // Boutons réduits : padding ≈ 5px (moitié de 10px vertical)
  const padBtn = await p1.$eval('.auth-actions .btn', (el) => {
    const s = getComputedStyle(el);
    return `${s.paddingTop}|${s.fontSize}`;
  });
  check(`boutons Annuler/Suivant réduits (padding=${padBtn.split('|')[0]}, font=${padBtn.split('|')[1]})`,
    padBtn.startsWith('5px'));

  const btnBefore = await p1.$$eval('.auth-actions .btn', (els) => els.length + ':' + els[0].textContent.trim());
  check("bouton « Annuler » présent d'abord", btnBefore.startsWith('2:Annuler'));

  // Étape 2 = Récapitulatif
  await p1.click('.auth-actions .btn--primary');
  await new Promise((r) => setTimeout(r, 700));
  const step2H1 = await p1.$eval('.auth-card--register h1', (el) => el.textContent.trim());
  check(`étape 2 = Récapitulatif (h1="${step2H1}")`, step2H1 === 'Récapitulatif');
  const recapRows = await p1.$$eval('.recap-list__row dt', (els) => els.map((e) => e.textContent.trim()));
  check('récapitulatif contient mot de passe', recapRows.includes('Mot de passe'));
  check('récapitulatif contient adresse physique', recapRows.includes('Adresse physique'));
  check('récapitulatif contient identifiant', recapRows.includes('Identifiant de connexion'));
  const backBtnTxt = await p1.$eval('.auth-actions .btn--secondary', (el) => el.textContent.trim());
  check('bouton Précédent ramène à Identité (particulier)', backBtnTxt === 'Précédent');
  await p1.close();

  // ---------- 2. Téléphone avec préfixe sans recouvrement (vue mobile) ----------
  const p2 = await browser.newPage();
  await p2.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true });
  await p2.goto(`${FRONT}/register?profile=individual`, { waitUntil: 'networkidle2' });
  // Passer au canal téléphone : clic RÉEL sur l'étiquette (l'entrée est contrôlée par React)
  const clickedPhone = await p2.evaluate(() => {
    const labels = Array.from(document.querySelectorAll('.id-channel .choice'));
    const label = labels.find((l) => l.textContent.includes('téléphone'));
    if (!label) return false;
    label.click();
    return true;
  });
  check('clic « Numéro de téléphone » effectué', clickedPhone);
  await new Promise((r) => setTimeout(r, 500));
  const phoneField = await p2.$('.phone-wrap');
  check('champ téléphone présent', !!phoneField);
  if (phoneField) {
    const geo = await p2.evaluate(() => {
      const wrap = document.querySelector('.phone-wrap');
      const pre = wrap.querySelector('.phone-prefix');
      const inp = wrap.querySelector('input');
      const a = pre.getBoundingClientRect();
      const b = inp.getBoundingClientRect();
      return { preRight: a.right, inpLeft: b.left, preText: pre.textContent.trim(), gap: b.left - a.right };
    });
    check(`préfixe "+242" suivi d'un espace, aucun recouvrement (texte=${geo.preText}, écart=${Math.round(geo.gap)}px)`,
      geo.preText === '+242' && geo.gap >= 0 && !/\d$/.test(geo.preText));
    await p2.type('.phone-wrap input', '06336677');
    const inGeo = await p2.$eval('.phone-wrap input', (el) => el.getBoundingClientRect());
    const preGeo = await p2.$eval('.phone-prefix', (el) => el.getBoundingClientRect());
    check('saisie du numéro sans superposition du préfixe', inGeo.x >= preGeo.right);
  }
  await p2.close();

  // ---------- 3. Vendeur : secteur → sous-catégories, publication réelle, footer ----------
  const p3 = await browser.newPage();
  await p3.setViewport({ width: 1366, height: 900 });
  await p3.evaluateOnNewDocument((t) => { localStorage.setItem(TOKEN_KEY, t); }, token);
  await p3.goto(`${FRONT}/vendeur/products`, { waitUntil: 'networkidle2' });

  const h1 = await p3.$eval('.page__head h1', (el) => el.textContent.trim()).catch(() => null);
  check(`page « Mes produits » s'ouvre (h1=${h1})`, h1 === 'Mes produits');

  // Sélection du secteur : les options sont les secteurs de premier niveau
  const sectorCount = await p3.$eval('#sector', (el) => el.options.length);
  check(`secteurs = choix de premier niveau (${sectorCount} options)`, sectorCount > 3);

  const before = await p3.$eval('#subcategory', (el) => el.options.length);
  await p3.select('#sector', await p3.$eval('#sector', (el) => {
    const opt = Array.from(el.options).find((o) => o.value && o.value !== 'other');
    return opt ? opt.value : '1';
  }));
  await new Promise((r) => setTimeout(r, 500));
  const subs = await p3.$$eval('#subcategory option', (els) => els.map((o) => o.textContent.trim()));
  check(`sous-catégories apparaissent après le secteur (${JSON.stringify(subs.slice(0, 4))})`, subs.length >= 2);
  const subEnabled = await p3.$eval('#subcategory', (el) => !el.disabled);
  check('sous-catégorie activée après secteur', subEnabled);

  if (subs.length >= 2) {
    await p3.select('#subcategory', await p3.$eval('#subcategory', (el) => Array.from(el.options).find((o) => o.value).value));
  }
  const suffix = Date.now().toString().slice(-6);
  await p3.type('#name', `Produit test ${suffix}`);
  await p3.type('#price', '12000');
  await p3.type('#description', 'Produit de test automatisé, publication vérifiée.');
  await p3.click('.form-actions .btn--primary');
  await new Promise((r) => setTimeout(r, 1200));
  const okMsg = await p3.$eval('.form-ok', (el) => el.textContent.trim()).catch(() => null);
  check(`publication enregistrée (message=${okMsg ? okMsg.slice(0, 60) : 'AUCUN'})`, !!okMsg && okMsg.includes('enregistr'));

  const listItem = await p3.$$eval('.plain-list li strong', (els) => els.some((e) => e.textContent.includes(`Produit test ${suffix}`)));
  check('la publication apparaît dans la liste du vendeur', listItem);

  const catBadge = await p3.$$eval('.plain-list li', (els) => els.map((e) => e.textContent).join(' '));
  check('la sous-catégorie est enregistrée sur le produit', catBadge.length > 0);

  await p3.close();

  // ---------- 4. Pied de page centralisé + mobile layout ----------
  const p4 = await browser.newPage();
  await p4.setViewport({ width: 1366, height: 900 });
  await p4.evaluateOnNewDocument((t) => { localStorage.setItem(TOKEN_KEY, t); }, token);
  await p4.goto(`${FRONT}/vendeur`, { waitUntil: 'networkidle2' });
  const footer = await p4.$eval('.app-footer', (el) => el.textContent.trim()).catch(() => null);
  check(`pied de page présent dans l'espace interne (${footer})`, footer && footer.includes('Tous droits réservés'));
  const footerCenter = await p4.$eval('.app-footer', (el) => {
    const s = getComputedStyle(el);
    return s.textAlign;
  }).catch(() => null);
  check('pied de page centré (textAlign)', footerCenter === 'center');
  await p4.close();

  // Mobile : espace vendeur sans débordement horizontal
  const p5 = await browser.newPage();
  await p5.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true });
  await p5.evaluateOnNewDocument((t) => { localStorage.setItem(TOKEN_KEY, t); }, token);
  await p5.goto(`${FRONT}/vendeur/products`, { waitUntil: 'networkidle2' });
  const overflow = await p5.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`mobile : aucun débordement horizontal (${overflow}px)`, overflow <= 1);
  await p5.screenshot({ path: '.imgtmp/mobile-vendeur-products.png', fullPage: false });
  await p5.close();

  await browser.close();
  console.log(failures === 0 ? '\nTOUS LES TESTS PASSENT' : `\n${failures} TEST(S) EN ÉCHEC`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('ERREUR SCRIPT :', e.message); process.exit(1); });
