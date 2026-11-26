// Vérification headless (réelle) — interfaces des acteurs ALL BUSINESS.
// Pour chaque acteur : connexion, sidebar filtrée par rôle, Mon profil + Paramètres,
// thème sombre/clair, sidebar rétractable, navigation mobile sans débordement.
const puppeteer = require('puppeteer-core');

const BASE = 'http://127.0.0.1:5170';
const API = 'http://127.0.0.1:4000/api/v1';
const PWD = 'allbusiness2026';

const ACTORS = [
  { id: 'admin@allbusiness.dev', space: 'Espace administration', navAtLeast: ['Tableau de bord', 'Demandes', 'Missions', 'Paiements', 'Reçus', 'Comptes internes', 'Paramètres métier', 'Mon profil', 'Paramètres'] },
  { id: 'ops@allbusiness.dev', space: 'Espace opérations', navAtLeast: ['Demandes', 'Missions', 'Mon profil'] },
  { id: 'kyc@allbusiness.dev', space: 'Espace vérification KYC', navAtLeast: ['KYC', 'Demandes', 'Mon profil'] },
  { id: 'finance@allbusiness.dev', space: 'Espace finance', navAtLeast: ['Paiements', 'Reversements', 'Reçus', 'Finance & trésorerie', 'Mon profil'] },
  { id: 'validator@allbusiness.dev', space: 'Espace validation financière', navAtLeast: ['Paiements', 'Reversements', 'Mon profil'] },
  { id: 'client@allbusiness.dev', space: 'Espace client', navAtLeast: ['Demandes', 'Missions', 'Paiements', 'Reçus', 'Mon profil', 'Paramètres'], navAbsent: ['Comptes internes', 'Journal d\'audit', 'Paramètres métier'] },
  { id: 'provider@allbusiness.dev', space: 'Espace prestataire', navAtLeast: ['Missions', 'Paiements', 'Reçus', 'Mon profil', 'Paramètres'], navAbsent: ['Demandes', 'Comptes internes'] },
  { id: 'entreprise@allbusiness.dev', space: 'Espace entreprise', navAtLeast: ['Demandes', 'Mon profil', 'Paramètres'] },
  { id: 'agent@allbusiness.dev', space: 'Espace centre d\u2019appels', navAtLeast: ['Demandes', 'Missions', 'Mon profil'], navAbsent: ['Reversements'] },
  { id: 'supervisor@allbusiness.dev', space: 'Espace supervision', navAtLeast: ['Demandes', 'Missions', 'Mon profil'] },
  { id: 'direction@allbusiness.dev', space: 'Espace direction', navAtLeast: ['Tableau de bord', 'Mon profil'] },
  { id: 'auditor@allbusiness.dev', space: 'Espace audit', navAtLeast: ['Tableau de bord', 'Mon profil'], navAbsent: ['Comptes internes'] },
];

const results = [];
let failures = 0;
function check(label, ok, extra = '') {
  results.push(`${ok ? '✅' : '❌'} ${label}${extra ? ` — ${extra}` : ''}`);
  if (!ok) failures += 1;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function textOf(page, sel) {
  return page.$eval(sel, (el) => (el.textContent || '').trim()).catch(() => null);
}
async function exists(page, sel) {
  return (await page.$(sel)) !== null;
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: 'new',
    args: ['--no-sandbox'],
  });

  for (const actor of ACTORS) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 900 });
    await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });

    // Connexion par API réelle (identifiant téléphone OU e-mail), token dans localStorage.
    const hit = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: actor.id, password: PWD }),
    });
    const loginRes = { status: hit.status, body: await hit.json().catch(() => null) };

    check(`${actor.id} : connexion HTTP 200`, loginRes.status === 200);
    if (loginRes.status !== 200) { await page.close(); continue; }

    await page.evaluate((t) => localStorage.setItem('ab_access_token', t), loginRes.body.data.accessToken);

    // Dashboard : sidebar filtrée par rôle.
    await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle0' });
    await sleep(700);
    const space = await textOf(page, '.sidebar__brand small');
    check(`${actor.id} : espace « ${actor.space} »`, space === actor.space, `reçu: ${space}`);

    const navLabels = await page.$$eval('.sidebar__nav .sidebar__label', (els) => els.map((e) => e.textContent.trim()));
    const missing = (actor.navAtLeast ?? []).filter((n) => !navLabels.includes(n));
    check(`${actor.id} : navigation attendue présente`, missing.length === 0, missing.length ? `manque: ${missing.join(', ')}` : navLabels.join(' · '));
    const present = (actor.navAbsent ?? []).filter((n) => navLabels.includes(n));
    check(`${actor.id} : navigation refusée absente`, present.length === 0, present.length ? `interdit visible: ${present.join(', ')}` : '');

    // Mon profil et Paramètres navigables pour tous.
    await page.click('a[href="/profil"]');
    await page.waitForSelector('h1', { timeout: 8000 });
    const h1a = await textOf(page, 'h1');
    check(`${actor.id} : page Mon profil`, h1a === 'Mon profil', h1a ?? '');
    check(`${actor.id} : bloc photo de profil`, await exists(page, '.profile-avatar-row'));

    await page.click('a[href="/parametres-compte"]');
    await sleep(600);
    const h1b = await textOf(page, 'h1');
    check(`${actor.id} : page Paramètres du compte`, h1b === 'Paramètres du compte', h1b ?? '');
    check(`${actor.id} : blocs mot de passe + e-mail + thème`, (await exists(page, 'input[type="password"]')) && (await exists(page, '.theme-picker')));

    // Thème sombre : bascule réelle + persistance locale.
    await page.click('.theme-picker .theme-option:nth-child(2)');
    await sleep(300);
    const themeDark = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    check(`${actor.id} : mode sombre appliqué`, themeDark === 'dark', themeDark ?? '');
    await page.click('.theme-picker .theme-option:nth-child(1)');
    await sleep(200);
    const themeLight = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    check(`${actor.id} : retour clair`, themeLight === 'light', themeLight ?? '');

    // Sidebar rétractable : la grille passe en mode réduit puis revient.
    const beforeW = await page.$eval('.sidebar', (el) => el.getBoundingClientRect().width);
    await page.click('.sidebar__collapse');
    await sleep(300);
    const collapsed = await page.evaluate(() => document.querySelector('.layout').classList.contains('is-collapsed'));
    const afterW = await page.$eval('.sidebar', (el) => el.getBoundingClientRect().width);
    check(`${actor.id} : sidebar rétractable (état + largeur)`, collapsed && afterW < beforeW - 40, `${Math.round(beforeW)}→${Math.round(afterW)}px`);
    await page.click('.sidebar__collapse');
    await sleep(200);
    const restored = await page.evaluate(() => !document.querySelector('.layout').classList.contains('is-collapsed'));
    check(`${actor.id} : sidebar re-déployée`, restored);

    await page.close();
  }

  // ---- Mobile (390×844) : burger, tiroir, aucun débordement horizontal ----
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  const loginRes2 = await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'client@allbusiness.dev', password: PWD }),
  });
  const login = await loginRes2.json();
  await page.evaluate((t) => localStorage.setItem('ab_access_token', t), login.data.accessToken);
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle0' });
  await sleep(700);

  const burgerVisible = await page.$eval('.topbar__burger', (el) => getComputedStyle(el).display !== 'none');
  check('mobile : burger visible en haut à gauche', burgerVisible);

  const sidebarHiddenBefore = await page.$eval('.sidebar', (el) => el.getBoundingClientRect().left < 0);
  check('mobile : sidebar fermée par défaut (hors écran)', sidebarHiddenBefore);

  await page.click('.topbar__burger');
  await sleep(400);
  const sidebarVisible = await page.$eval('.sidebar', (el) => el.getBoundingClientRect().left >= 0 && getComputedStyle(el).transform === 'none');
  check('mobile : tiroir de navigation ouvert', sidebarVisible);

  // Navigation dans le tiroir : Mon profil (+ re-tente : les affichages tactiles peuvent retarder).
  await page.click('a[href="/profil"]');
  await page.waitForFunction(() => location.pathname === '/profil', { timeout: 3000 }).catch(() => undefined);
  if (await page.evaluate(() => location.pathname) !== '/profil') {
    await page.click('a[href="/profil"]');
    await page.waitForFunction(() => location.pathname === '/profil', { timeout: 5000 }).catch(() => undefined);
  }
  await sleep(600);
  const h1m = await textOf(page, 'h1');
  check('mobile : navigation Mon profil depuis le tiroir', h1m === 'Mon profil', h1m ?? '');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth) - await page.evaluate(() => window.innerWidth);
  check('mobile : aucun débordement horizontal', overflow <= 2, `${overflow}px`);

  await browser.close();

  console.log(results.join('\n'));
  console.log(`\n${failures === 0 ? 'TOUS ✅' : `${failures} ÉCHEC(S)`} — ${results.length} contrôles`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('ERREUR:', e.message); console.log(results.join('\n')); process.exit(2); });
