const BASE = 'http://127.0.0.1:4000/api/v1';
let pass = 0;
let fail = 0;
function check(name, condition, detail = '') {
  if (condition) { pass += 1; console.log(`OK   ${name}`); }
  else { fail += 1; console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
}

async function call(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let payload = null;
  try { payload = await res.json(); } catch { payload = null; }
  return { status: res.status, data: payload?.data ?? payload, error: payload?.error };
}

const ACCOUNTS = [
  ['vendeur@allbusiness', 'vendeur', 'ad.manage_own'],
  ['agentkyc@allbusiness', 'agent_kyc', 'kyc.review'],
  ['resp.financier@allbusiness', 'finance_validator', 'payment.validate'],
  ['agent.centre@allbusiness', 'agent_call', 'request.view_all'],
  ['resp.operation@allbusiness', 'ops_manager', 'mission.create_order'],
  ['admin@allbusiness', 'admin', 'settings.manage'],
  ['prestataire@allbusiness', 'provider', 'mission.accept'],
  ['client.entreprise@allbusiness', 'client_company', 'request.create'],
  ['client.particulier@allbusiness', 'client', 'request.create'],
];

const tokens = {};
console.log('--- Connexions et permissions ---');
for (const [email, role, permission] of ACCOUNTS) {
  const res = await call('/auth/login', { method: 'POST', body: { identifier: email, password: 'allbusiness' } });
  check(`${email} se connecte`, res.status === 200 && Boolean(res.data?.accessToken), `HTTP ${res.status} ${res.error?.message ?? ''}`);
  const user = res.data?.user;
  check(`${email} a le rôle ${role}`, user?.roles?.includes(role), JSON.stringify(user?.roles));
  check(`${email} possède ${permission}`, user?.permissions?.includes(permission), JSON.stringify(user?.permissions));
  if (user?.publicId) tokens[role] = res.data.accessToken;
  const me = await call('/auth/me', { token: res.data?.accessToken });
  check(`${email} /auth/me`, me.status === 200 && me.data?.publicId === user?.publicId, `HTTP ${me.status}`);
}

console.log('--- Droits retirés au client (publicité) / doublons sidebar ---');
const clientLogin = await call('/auth/login', { method: 'POST', body: { identifier: 'client.particulier@allbusiness', password: 'allbusiness' } });
const clientPerms = clientLogin.data?.user?.permissions ?? [];
check('client particulier sans ad.manage_own', !clientPerms.includes('ad.manage_own'));
check('client particulier sans ad.review', !clientPerms.includes('ad.review'));
check('client particulier conserve provider.search', clientPerms.includes('provider.search'));

console.log('--- Recherche prestataires combinée ---');
const byName = await call('/providers?q=Atelier', { token: tokens.client });
check('recherche par nom renvoie un objet items/sectors', byName.status === 200 && Array.isArray(byName.data?.items), `HTTP ${byName.status}`);
check('recherche par nom trouve Atelier Papy', byName.data?.items?.some((p) => /Atelier Papy|Papy/.test(`${p.legal_name} ${p.first_name}`)), JSON.stringify(byName.data?.items?.map((p) => p.legal_name)));
const bySector = await call('/providers?sector=1', { token: tokens.client });
check('filtre secteur BTP (id 1) renvoie le prestataire', bySector.data?.items?.length >= 1, `items=${bySector.data?.items?.length}`);
const bySub = await call('/providers?sector=1&subsector=9', { token: tokens.client });
check('secteur + sous-secteur (électricité) combinés', bySub.data?.items?.length >= 1, `items=${bySub.data?.items?.length}`);
const byWrongSub = await call('/providers?sector=1&subsector=12', { token: tokens.client });
check('combinaison incohérente ne renvoie rien', byWrongSub.data?.items?.length === 0, `items=${byWrongSub.data?.items?.length}`);
const detail = await call('/providers/U-DEMO-PROV', { token: tokens.client });
check('fiche profil prestataire consultable', detail.status === 200 && detail.data?.specialties?.length >= 2, JSON.stringify(detail.data?.specialties));
check('fiche profil expose les zones', Array.isArray(detail.data?.serviceAreas) && detail.data.serviceAreas.length >= 1);

console.log('--- Scénario 2 : accès publicitaire du vendeur ---');
const access = await call('/ads/access', { token: tokens.vendeur });
check('accès vendeur en attente', access.status === 200 && access.data?.request?.status === 'pending', JSON.stringify(access.data));
check('dépôt bloqué avant validation', (await call('/ads', { method: 'POST', token: tokens.vendeur, body: { title: 'Test bloqué', message: 'Annonce test', adType: 'banner', durationDays: 7 } })).status === 403);
const accessList = await call('/ads/access-requests', { token: tokens.admin });
check('file des demandes visible par l’admin', accessList.status === 200 && accessList.data?.some((r) => r.publicId === 'ADA-DEMO-VEND'));
const approve = await call('/ads/access-requests/ADA-DEMO-VEND/review', { method: 'POST', token: tokens.admin, body: { action: 'approve' } });
check('accord de l’accès publicitaire', approve.status === 200 && approve.data?.status === 'approved', `HTTP ${approve.status} ${JSON.stringify(approve.error)}`);
const accessAfter = await call('/ads/access', { token: tokens.vendeur });
check('vendeur autorisé après accord', accessAfter.data?.canSubmit === true);

console.log('--- Produits : visuel, origine, prix promo ---');
const created = await call('/products', {
  method: 'POST', token: tokens.vendeur,
  body: {
    name: 'Test annonce API', description: 'Produit de vérification avec promotion.',
    priceFcfa: 7500, promoPriceFcfa: 6000, ownership: 'personal',
    imageUrl: '/img/produits/baskets.svg', categoryId: 21,
  },
});
check('dépôt produit vendeur', created.status === 201 && created.data?.publicId, `HTTP ${created.status} ${JSON.stringify(created.error)}`);
const invalidPromo = await call('/products', {
  method: 'POST', token: tokens.vendeur,
  body: { name: 'Promo invalide', description: 'Test', priceFcfa: 5000, promoPriceFcfa: 6000, ownership: 'shop' },
});
check('promo >= prix initial refusée', invalidPromo.status === 422, `HTTP ${invalidPromo.status}`);
if (created.data?.publicId) {
  const review = await call(`/products/${created.data.publicId}/review`, { method: 'POST', token: tokens.admin, body: { action: 'approve' } });
  check('validation admin de la publication', review.status === 200 && review.data?.status === 'published', `HTTP ${review.status}`);
  const showcase = await call('/products/public');
  check('annonce publiée visible sur la vitrine publique', showcase.data?.some((p) => p.publicId === created.data.publicId));
  const cleanup = await call(`/products/${created.data.publicId}`, { method: 'DELETE', token: tokens.vendeur });
  check('retrait de l’annonce de test', cleanup.status === 200);
}
const showcaseSeed = await call('/products/public');
check('8 annonces vendeur seedées visibles', showcaseSeed.data?.length >= 8, `n=${showcaseSeed.data?.length}`);
check('annonce avec prix barré + promo', showcaseSeed.data?.some((p) => p.promoPriceFcfa != null && p.promoPriceFcfa < p.priceFcfa));
check('annonce voiture présente', showcaseSeed.data?.some((p) => /Voiture/i.test(p.name)));

console.log(`\nRésultat : ${pass} OK, ${fail} échec(s).`);
process.exit(fail ? 1 : 0);
