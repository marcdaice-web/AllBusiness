const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /Failed to load resource|Unexpected token|500|SyntaxError/i.test(msg.text())) {
      errors.push(msg.text());
    }
  });
  page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
  await page.goto('http://127.0.0.1:5170/', { waitUntil: 'networkidle0', timeout: 35000 });
  await page.waitForTimeout(500);
  const rootExists = await page.evaluate(() => !!document.getElementById('root'));
  const publicPageExists = await page.evaluate(() => !!document.querySelector('body.public-page'));
  const homePageExists = await page.evaluate(() => document.querySelector('body.public-page .public-page'));
  const secteursExists = await page.evaluate(() => !!document.getElementById('secteurs'));
  const sectorText = secteursExists ? (await page.$eval('#secteurs', el => el.innerText.replace(/\s+/g, ' ').trim())) : '';
  const espacePromotionExists = await page.evaluate(() => !!document.getElementById('espace-promotion'));
  const showcaseExists = await page.evaluate(() => !!document.querySelector('.public-showcase'));
  const showcaseCards = await page.evaluate(() => document.querySelectorAll('.public-showcase .showcase-card').length);
  const heroTaglineExists = await page.evaluate(() => !!document.querySelector('.public-hero__tagline'));
  const heroTaglineText = heroTaglineExists ? (await page.$eval('.public-hero__tagline', el => el.innerText.replace(/\s+/g, ' ').trim())) : '';
  const commentCaMarcheExists = await page.evaluate(() => document.getElementById('fonctionnement') !== null);
  const commentCaMarcheText = commentCaMarcheExists ? (await page.$eval('#fonctionnement h2', el => el.innerText.replace(/\s+/g, ' ').trim())) : '';
  const createdAccountLinks = await page.evaluate(() => {
    const anchors = Array.from(document.querySelectorAll('a[href*="opportunites"], a[href*="register"]'));
    return anchors.map(a => a.href).slice(0, 6);
  });
  const info = {
    rootExists,
    publicPageExists,
    homePageExists,
    secteursExists,
    sectorText,
    espacePromotionExists,
    showcaseExists,
    showcaseCards,
    heroTaglineExists,
    heroTaglineText,
    commentCaMarcheExists,
    commentCaMarcheText,
    createdAccountLinks,
    errors: errors.slice(0, 30),
    title: await page.title(),
    url: page.url(),
  };
  await browser.close();
  console.log(JSON.stringify(info, null, 2));
})().catch((e) => {
  console.error('page-verify failed:', e.message);
  process.exit(1);
});
