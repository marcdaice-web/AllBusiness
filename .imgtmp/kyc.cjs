const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 1000 } });
  await p.goto('http://localhost:5170/login');
  const t = await p.evaluate(async () => {
    const r = await fetch('http://localhost:4000/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identifier:'client.particulier@allbusiness',password:'allbusiness'})});
    const j = await r.json(); return j?.data?.accessToken ?? j?.accessToken;
  });
  await p.evaluate(x => localStorage.setItem('ab_access_token', x), t);
  await p.goto('http://localhost:5170/espace-client/kyc');
  await p.waitForTimeout(1800);
  await p.locator('#cp-main').scrollIntoViewIfNeeded();
  await p.waitForTimeout(700);
  await p.screenshot({ path: '.imgtmp/kyc.png' });
  await b.close();
})();
