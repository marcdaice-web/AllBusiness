const patterns = [
  '/',
  '/index.html',
  '/src/main.tsx',
  '/src/features/public/HomePage.tsx',
  '/src/features/public/public.css',
  '/src/styles/global.css',
  '/src/styles/theme.ts',
  '/src/api/client.ts',
  '/src/api/endpoints.ts',
  '/src/common/format.ts',
  '/src/common/network.ts',
  '/img/photo-client-telephone.jpg',
  '/img/photo-prestataire.jpg',
  '/img/photo-entreprise.jpg',
  '/img/photo-vendeur-boutique.jpg',
  '/img/produits/watch.jpg',
  '/img/produits/fleurs.jpg',
  '/img/produits/ustensiles.jpg',
  '/img/produits/beauté.jpg',
  '/img/produits/ustensiles-640.jpg',
  '/img/produits/basket.jpg',
  '/img/produits/baskets.svg',
  '/img/produits/beauté-640.jpg',
  '/img/produits/fleurs-640.jpg',
  '/img/produits/sac.svg',
  '/img/produits/voiture.svg',
  '/img/produits/casserole.svg',
  '/img/produits/cuilleres.svg',
];

(async () => {
  const results = [];
  for (const url of patterns) {
    const t0 = performance.now();
    let status = null;
    let size = null;
    let error = null;
    try {
      const res = await fetch(`http://127.0.0.1:5170${url}`);
      status = res.status;
      const blob = await res.clone().blob();
      size = blob.size;
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        error = text.slice(0, 1200);
      }
    } catch (e) {
      error = e.message;
    }
    results.push({ url, status, size, dtMs: Math.round(performance.now() - t0), error: error?.slice(0, 600) });
  }
  console.log(JSON.stringify(results, null, 2));
})().catch(err => {
  console.error(err);
  process.exit(1);
});
