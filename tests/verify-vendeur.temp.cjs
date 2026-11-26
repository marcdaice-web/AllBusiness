// Contrôle réel de l'espace vendeur : pages /vendeur, /vendeur/profile, /vendeur/products.
// Ouvre un vrai navigateur (puppeteer-core + Chrome), jeton vendeur démo en localStorage.
process.chdir(__dirname);
const puppeteer = require('puppeteer-core');
const fs = require('fs');

const BASE = 'http://127.0.0.1:5170';
const BACKEND = 'http://127.0.0.1:4000';

async function main() {
  // 1. Jeton vendeur réel via l'API
  const res = await fetch(`${BACKEND}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'dev.vendeur@allbusiness.dev', password: 'allbusiness' }),
  });
  const json = await res.json();
  if (!json.success) throw new Error('login vendeur échoué : ' + JSON.stringify(json).slice(0, 200));
  const token = json.data.accessToken;

  const browser = await puppeteer.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const problems = [];

  await page.evaluateOnNewDocument((t) => {
    localStorage.setItem('ab_access_token', t);
  }, token);

  const check = async (path, textExpected, selectId) => {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0', timeout: 45000 });
    const body = await page.evaluate(() => document.body.innerText);
    if (!body.includes(textExpected)) problems.push(`${path} : « ${textExpected} » introuvable`);
    let optionCount = 0;
    if (selectId) {
      optionCount = await page.evaluate((id) => document.querySelectorAll(`#${id} option`).length, selectId);
      if (!optionCount) problems.push(`${path} : sélecteur #${selectId} absent`);
    }
    console.log(`OK ${path} (${textExpected}, ${selectId ? `#${selectId}: ${optionCount} options` : ''})`);
  };

  await check('/vendeur', 'Tableau de bord du vendeur');
  await check('/vendeur/profile', 'Mon profil vendeur', 'country');
  await check('/vendeur/products', 'Mes produits', 'sector');
  await check('/vendeur/zones', 'Zones de vente', 'zone-country');
  await check('/vendeur/profile', 'Localisation principale (§3)', 'zone-quarter-0');

  // La carte de zone modifiable (zone-card) doit proposer pays/ville/département
  await page.goto(`${BASE}/vendeur/profile`, { waitUntil: 'networkidle0', timeout: 45000 });
  const selectors = await page.evaluate(() => ({
    zoneCountry: !!document.querySelector('#zone-country-0'),
    zoneCity: !!document.querySelector('#zone-city-0'),
    zoneDept: !!document.querySelector('#zone-department-0'),
    zoneQuarter: !!document.querySelector('#zone-quarter-0'),
    zoneAddress: !!document.querySelector('#zone-address-0'),
    zoneNote: !!document.querySelector('#zone-note-0'),
  }));
  console.log('Champs de la carte de zone :', JSON.stringify(selectors));
  for (const [k, v] of Object.entries(selectors)) if (!v) problems.push(`/vendeur/profile : champ ${k} absent`);

  await browser.close();
  if (problems.length) {
    console.log('PROBLÈMES :');
    problems.forEach((p) => console.log(' -', p));
    process.exit(1);
  }
  console.log('TOUS LES CONTRÔLES PASSENT');
}

main().catch((e) => { console.error('ERREUR :', e.message); process.exit(1); });
