const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (/^((Error|Uncaught|Failed to load resource)/i.test(msg.text())) || msg.type() === 'error') {
      errors.push(msg.text());
    }
  });
  page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
  await page.goto('http://127.0.0.1:5170/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(800);
  const bodyText = await page.evaluate(() => document.body?.innerText?.trim() ?? '');
  const rootText = await page.evaluate(() => document.getElementById('root')?.innerText?.trim() ?? '');
  const hasPublicPage = await page.evaluate(() => !!document.querySelector('body.public-page'));
  const hasShowcase = await page.evaluate(() => !!document.querySelector('.public-showcase'));
  const hasSector = await page.evaluate(() => !!document.querySelector('#secteurs, .public-sentence'));
  const hasEspacePromo = await page.evaluate(() => !!document.getElementById('espace-promotion'));
  const info = {
    hasPublicPage,
    hasShowcase,
    hasSector,
    hasEspacePromo,
    bodySnippet: bodyText.slice(0, 400),
    rootSnippet: rootText.slice(0, 400),
    errors: errors.slice(0, 25),
    url: page.url(),
    title: await page.title(),
    readyState: page.evaluate(() => document.readyState),
  };
  await browser.close();
  console.log(JSON.stringify(info, null, 2));
})().catch((e) => {
  console.error('Puppeteer failed, trying describe on stderr:', e.message);
  process.exit(1);
});
