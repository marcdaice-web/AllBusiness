const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:5170/', { waitUntil: 'networkidle2', timeout: 30000 });
  await new Promise(r => setTimeout(r, 700));
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.screenshot({ path: 'C:/tmp/m1.png' });
  await page.evaluate(() => document.querySelector('#opportunites').scrollIntoView({ block: 'start' }));
  await new Promise(r => setTimeout(r, 900));
  await page.screenshot({ path: 'C:/tmp/m2.png' });
  console.log('scrollW', w);
  await browser.close();
})();
