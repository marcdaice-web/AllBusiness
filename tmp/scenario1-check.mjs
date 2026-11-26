const BASE = 'http://127.0.0.1:4000/api/v1';
let pass = 0;
let fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`OK   ${name}`); }
  else { fail += 1; console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
};

const login = async (id) => {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: id, password: 'allbusiness' }),
  });
  return (await r.json()).data.accessToken;
};

const token = await login('client.particulier@allbusiness');

const created = await fetch(`${BASE}/requests`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  body: JSON.stringify({
    title: 'Réparation de la pompe à eau du jardin',
    description: 'La pompe ne démarre plus depuis hier. Diagnostic et réparation demandés, photos jointes.',
    location: 'Brazzaville — Bacongo',
  }),
});
const createdBody = await created.json();
check('création de la demande client', created.status === 201 && createdBody.data?.publicId, JSON.stringify(createdBody));
const publicId = createdBody.data?.publicId;

// Petite image PNG réelle (1×1 px) envoyée en multipart.
const png = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082',
  'hex',
);
const form = new FormData();
form.append('file', new Blob([png], { type: 'image/png' }), 'pompe.png');
const upload = await fetch(`${BASE}/requests/${publicId}/attachments`, {
  method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form,
});
const uploadBody = await upload.json();
check('téléversement de la pièce jointe', upload.status === 201 && uploadBody.data?.filePublicId, `HTTP ${upload.status} ${JSON.stringify(uploadBody)}`);
const filePublicId = uploadBody.data?.filePublicId;

const detailRes = await fetch(`${BASE}/requests/${publicId}`, { headers: { Authorization: `Bearer ${token}` } });
const detail = (await detailRes.json()).data;
check('détail de la demande en camelCase', detailRes.status === 200 && detail?.createdAt && detail?.reference, JSON.stringify(Object.keys(detail ?? {}).slice(0, 8)));
check('pièce jointe listée dans la demande', detail?.attachments?.length === 1 && detail.attachments[0].publicId === filePublicId, JSON.stringify(detail?.attachments));
check('historique exposé (tableau)', Array.isArray(detail?.history));

const download = await fetch(`${BASE}/requests/${publicId}/attachments/${filePublicId}`, {
  headers: { Authorization: `Bearer ${token}` },
});
const bytes = Buffer.from(await download.arrayBuffer());
check('téléchargement de la pièce jointe', download.status === 200 && download.headers.get('content-type')?.includes('image/png'), `HTTP ${download.status}`);
check('contenu PNG intact', bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a');

// Un autre client ne doit pas accéder à la pièce jointe.
const otherToken = await login('client.entreprise@allbusiness');
const forbidden = await fetch(`${BASE}/requests/${publicId}/attachments/${filePublicId}`, {
  headers: { Authorization: `Bearer ${otherToken}` },
});
check('accès refusé à un autre client', forbidden.status === 403, `HTTP ${forbidden.status}`);

// L'agent du centre d'appels (request.view_all) peut consulter le dossier et la pièce.
const agentToken = await login('agent.centre@allbusiness');
const agentDetail = await fetch(`${BASE}/requests/${publicId}`, { headers: { Authorization: `Bearer ${agentToken}` } });
check('l’agent du centre d’appels consulte la demande', agentDetail.status === 200, `HTTP ${agentDetail.status}`);

// Nettoyage : annulation tracée de la demande de test.
await fetch(`${BASE}/requests/${publicId}/status`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  body: JSON.stringify({ status: 'cancelled', reason: 'Vérification technique terminée' }),
});

console.log(`\nRésultat scénario 1 : ${pass} OK, ${fail} échec(s).`);
process.exit(fail ? 1 : 0);
