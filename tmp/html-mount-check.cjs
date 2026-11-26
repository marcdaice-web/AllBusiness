const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

  await page.goto('http://127.0.0.1:5170/', { waitUntil: 'networkidle0', timeout: 40000 });
  await page.waitForTimeout(1500);

  const rootMarkup = await page.evaluate(() => {
    const root = document.getElementById('root');
    if (!root) return 'no #root';
    return root.innerHTML.replace(/\s+/g, ' ').slice(0, 200);
  });

  const info = {
    rootMarkup,
    errors: errors.slice(0, 25),
    currentUrl: page.url(),
    title: await page.title(),
    hasPublicPage: await page.evaluate(() => !!document.querySelector('body.public-page')),
    hasHomePage: await page.evaluate(() => !!document.querySelector('body.public-page .public-page')),
  };
  await browser.close();
  console.log(JSON.stringify(info, null, 2));
})().catch((e) => {
  console.error('html-mount-check failed:', e.message);
  process.exit(1);
});
