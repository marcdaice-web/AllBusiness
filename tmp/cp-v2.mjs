import { chromium } from 'playwright';
const base = 'http://127.0.0.1:5170';
const api = 'http://127.0.0.1:4000/api/v1';
const login = await fetch(`${api}/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ identifier: 'client@allbusiness', password: 'allbusiness' }),
});
const token = (await login.json())?.data?.accessToken;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await page.addInitScript((t) => localStorage.setItem('ab_access_token', t), token);

await page.goto(`${base}/espace-client/tableau-de-bord`, { waitUntil: 'networkidle' });
const sidebarBg = await page.locator('.cp-side').evaluate((el) => getComputedStyle(el).backgroundImage);
const spaceCount = await page.locator('.cp-side__space').count();
const navCount = await page.locator('.cp-nav__link').count();
const lastNav = await page.locator('.cp-nav__link').last().innerText();
const topTitleCount = await page.locator('.cp-top__title').count();
const greetingCount = (await page.locator('.cp-top').innerText()).includes('Bonjour') ? 1 : 0;
const statsCount = await page.locator('.cp-stat').count();
const hasActivity = (await page.locator('#cp-main').innerText()).includes('Activité récente');
const logoutBg = await page.locator('.cp-nav__link--danger').evaluate((el) => getComputedStyle(el).color);
console.log(JSON.stringify({ sidebarBg, spaceCount, navCount, lastNav: lastNav.trim(), topTitleCount, greetingCount, statsCount, hasActivity, logoutColor: logoutBg }, null, 2));

await page.goto(`${base}/espace-client/prestataires`, { waitUntil: 'networkidle' });
const stepsTop = (await page.locator('#cp-main').innerText()).indexOf('1. Choisissez un profil');
const toolbarTop = (await page.locator('#cp-main').innerText()).indexOf('Rechercher');
console.log('PROVIDERS_STEPS_BEFORE_TOOLBAR', stepsTop >= 0 && stepsTop < toolbarTop);
const bottomSteps = (await page.locator('#cp-main').innerText()).includes('Comment fonctionne la sélection');
console.log('BOTTOM_STEPS_REMOVED', !bottomSteps);

await page.goto(`${base}/espace-client/messages`, { waitUntil: 'networkidle' });
await page.locator('button', { hasText: 'Nouvelle conversation' }).click();
await page.waitForTimeout(300);
console.log('MSG_MODAL', await page.locator('.cp-modal').count());
console.log('MSG_SUBJECT_REQUIRED', await page.locator('.cp-modal input[required]').count());

// Theme settings apply
await page.goto(`${base}/espace-client/parametres`, { waitUntil: 'networkidle' });
const before = await page.locator('.cp-app').getAttribute('data-cp-theme');
await page.locator('button', { hasText: 'Sombre' }).click();
await page.waitForTimeout(200);
const after = await page.locator('.cp-app').getAttribute('data-cp-theme');
console.log('SETTINGS_THEME', before, '->', after);

console.log('ERRORS', JSON.stringify([...new Set(errors)]));
await browser.close();
