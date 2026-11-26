const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await b.newPage({ viewport: { width: 1290, height: 1020 } });
  await p.goto('http://localhost:5170/login');
  const t = await p.evaluate(async () => {
    const r = await fetch('http://localhost:4000/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identifier:'prestataire@allbusiness',password:'allbusiness'})});
    const j = await r.json(); return j?.data?.accessToken ?? j?.accessToken;
  });
  await p.evaluate(x => localStorage.setItem('ab_access_token', x), t);
  await p.goto('http://localhost:5170/messagerie');
  await p.waitForTimeout(2400);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(500);
  const c = await p.locator('button:has-text("Nouvelle")').count();
  console.log('nouvelle btn:', c);
  await p.screenshot({ path: '.imgtmp/prestataire_reveil.png', fullPage: false });
  await b.close();
})();
