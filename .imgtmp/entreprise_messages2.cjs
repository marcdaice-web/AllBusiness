const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await b.newPage({ viewport: { width: 1400, height: 1000 } });
  await p.goto('http://localhost:5170/login');
  const t = await p.evaluate(async () => {
    const r = await fetch('http://localhost:4000/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identifier:'client.entreprise@allbusiness',password:'allbusiness'})});
    const j = await r.json(); return j?.data?.accessToken ?? j?.accessToken;
  });
  await p.evaluate(x => localStorage.setItem('ab_access_token', x), t);
  await p.goto('http://localhost:5170/demandes');
  await p.waitForTimeout(2200);
  await p.evaluate(() => window.scrollTo({top:0, left:0}));
  await p.waitForTimeout(500);
  const n = await p.locator('.data-table tbody tr').count();
  const thead = await p.locator('.data-table thead th').count();
  console.log('rows:', n, 'thead:', thead);
  await p.screenshot({ path: '.imgtmp/entreprise_messages2.png', fullPage: false });
  await b.close();
})();
