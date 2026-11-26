const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:5170/', { waitUntil: 'networkidle', timeout: 45000 });

  const title = await page.title();
  const heroTagline = await page.$eval('.public-hero__tagline', el => el.innerText.trim());
  const economicColor = await page.$eval('.public-hero__tagline span', el => window.getComputedStyle(el).color);
  const cmText = await page.$eval('section#fonctionnement h2', el => el.innerText.trim());
  const cmColor = await page.$eval('section#fonctionnement h2', el => window.getComputedStyle(el).color);
  const secteurText = await page.$eval('#secteurs .public-sentence', el => el.innerText.trim());
  const espaceEyebrow = await page.$eval('#espace-promotion .public-section__head .eyebrow--big', el => el.innerText.trim());

  const promoImageCount = await page.$$eval('#espace-promotion .showcase-card__media img', els => els.length);
  const promoImageSources = await page.$$eval('#espace-promotion .showcase-card__media img', els => els.slice(0, 8).map(e => e.src));

  await browser.close();

  console.log(JSON.stringify({
    title,
    heroTagline,
    economicColor,
    cmText,
    cmColor,
    secteurText,
    espaceEyebrow,
    promoImageCount,
    promoImageSources,
  }, null, 2));
})().catch(err => {
  console.error(err);
  process.exit(1);
});
