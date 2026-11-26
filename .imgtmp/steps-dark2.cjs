const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 980 } });
  await p.goto('http://localhost:5170/');
  await p.waitForTimeout(1500);
  await p.locator('#fonctionnement').scrollIntoViewIfNeeded();
  await p.waitForTimeout(800);
  await p.evaluate(() => document.documentElement.dataset.theme='dark');
  await p.waitForTimeout(500);
  await p.screenshot({ path: '.imgtmp/steps-dark2.png' });
  await b.close();
})();
