const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 980 } });
  await p.goto('http://localhost:5170/');
  await p.waitForTimeout(1500);
  await p.locator('#fonctionnement').scrollIntoViewIfNeeded();
  await p.waitForTimeout(800);
  await p.evaluate(() => document.documentElement.dataset.theme='dark');
  await p.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = 'html[data-theme="dark"] .public-section .public-step { transition: none; }';
    document.head.appendChild(style);
  });
  await p.waitForTimeout(400);
  await p.screenshot({ path: '.imgtmp/steps-dark-final.png' });
  await b.close();
})();
