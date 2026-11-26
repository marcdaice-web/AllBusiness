const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:5170/', { waitUntil: 'domcontentloaded', timeout: 45000 });

  await page.waitForTimeout(4000);

  const snapshot = await page.evaluate(() => {
    const byId = (id) => document.getElementById(id);
    const byQuery = (sel) => document.querySelector(sel);
    const byAll = (sel) => document.querySelectorAll(sel);
    return {
      title: document.title,
      htmlHead: document.documentElement.innerHTML.slice(0, 1200),
      bodySnippet: document.body.innerHTML.slice(0, 1200),
      hasPublicPage: !!document.querySelector('.public-page'),
      hasHero: !!byQuery('.public-hero'),
      hasHeroInner: !!byQuery('.public-hero__inner'),
      heroText: byQuery('.public-hero__inner') ? byQuery('.public-hero__inner').innerText.slice(0, 400) : null,
      hasFonctionnement: !!byQuery('section#fonctionnement'),
      hasSecteurs: !!byQuery('section#secteurs'),
      secteursText: byQuery('#secteurs .public-sentence') ? byQuery('#secteurs .public-sentence').innerText.trim() : null,
      hasEspacePromotion: !!byQuery('section#espace-promotion'),
      espacePromotionHead: byQuery('#espace-promotion .public-section__head') ? byQuery('#espace-promotion .public-section__head').innerText.trim() : null,
      espacePromotionImages: Array.from(byAll('#espace-promotion .showcase-card__media img')).map(el => el.src),
      showcaseCols: Array.from(byAll('#espace-promotion .public-showcase__col')).length,
      networkErrors: (window.performance?.getEntriesByType('resource') || [])
        .filter(r => r.type === 'fetch' || r.type === 'xhr')
        .map(r => ({ name: r.name, status: r.responseEnd > 0 ? 'interacted' : 'pending' })),
    };
  });

  await browser.close();
  console.log(JSON.stringify(snapshot, null, 2));
})().catch(err => {
  console.error(err);
  process.exit(1);
});
