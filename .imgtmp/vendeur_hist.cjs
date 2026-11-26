const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await b.newPage({ viewport: { width: 1300, height: 1000 } });
  await p.goto('http://localhost:5170/login');
  const t = await p.evaluate(async () => {
    const r = await fetch('http://localhost:4000/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identifier:'vendeur@allbusiness',password:'allbusiness'})});
    const j = await r.json(); return j?.data?.accessToken ?? j?.accessToken;
  });
  await p.evaluate(x => localStorage.setItem('ab_access_token', x), t);
  await p.goto('http://localhost:5170/commandes?historique=1');
  await p.waitForTimeout(2300);
  await p.evaluate(() => window.scrollTo({top:0,left:0}));
  await p.waitForTimeout(500);
  const nrows = await p.locator('table.orders-table tbody tr').count();
  const ths = await p.locator('table.orders-table thead th').count();
  console.log('historique rows:', nrows, 'th:', ths);
  await p.screenshot({ path: '.imgtmp/vendeur_hist.png', fullPage: false });
  await b.close();
})();
