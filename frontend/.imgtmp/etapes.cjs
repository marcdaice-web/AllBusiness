const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 1000 } });
  await p.goto('http://localhost:5170/');
  await p.waitForTimeout(1800);
  await p.screenshot({ path: '.imgtmp/etapes_clair.png', fullPage: true });
  await p.evaluate(() => { document.documentElement.setAttribute('data-theme','dark'); });
  await p.waitForTimeout(900);
  await p.screenshot({ path: '.imgtmp/etapes_sombre.png', fullPage: true });
  await b.close();
})();
