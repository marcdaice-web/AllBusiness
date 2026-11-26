const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:5170/', { waitUntil: 'networkidle', timeout: 45000 });

  const title = await page.title();
  const heroTagline = await page.evaluate(() => {
    const el = document.querySelector('.public-hero__tagline');
    return el ? el.innerText.trim() : null;
  });
  const economicColor = await page.evaluate(() => {
    const el = document.querySelector('.public-hero__tagline span');
    return el ? window.getComputedStyle(el).color : null;
  });
  const cmText = await page.evaluate(() => {
    const el = document.querySelector('section#fonctionnement h2');
    return el ? el.innerText.trim() : null;
  });
  const cmColor = await page.evaluate(() => {
    const el = document.querySelector('section#fonctionnement h2');
    return el ? window.getComputedStyle(el).color : null;
  });
  const secteurText = await page.evaluate(() => {
    const el = document.querySelector('#secteurs .public-sentence');
    return el ? el.innerText.trim() : null;
  });
  const espaceEyebrow = await page.evaluate(() => {
    const el = document.querySelector('#espace-promotion .public-section__head .eyebrow--big');
    return el ? el.innerText.trim() : null;
  });

  const promoImageCount = await page.evaluate(() => {
    return document.querySelectorAll('#espace-promotion .showcase-card__media img').length;
  });
  const promoImageSources = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('#espace-promotion .showcase-card__media img')).slice(0, 8).map(e => e.src);
  });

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
