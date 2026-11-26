const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage();

  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', err => errors.push(err.message));
  page.on('requestfailed', req => errors.push(`FAILED ${req.url()} :: ${req.failure()?.errorText || ''}`));

  await page.goto('http://127.0.0.1:5170/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(3000);

  const rootHtml = await page.evaluate(() => document.getElementById('root')?.innerHTML?.slice(0, 2000) ?? null);

  await browser.close();

  console.log(JSON.stringify({
    consoleErrors: errors.slice(0, 25),
    rootHtml,
  }, null, 2));
})().catch(err => {
  console.error(err);
  process.exit(1);
});
