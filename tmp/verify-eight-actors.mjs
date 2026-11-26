// Vérification réelle des 8 comptes, des 5 scénarios et du PDF d'ordre de mission.
const API = 'http://127.0.0.1:4000/api/v1';

const accounts = [
  ['client@allbusiness', 'client', 'Client particulier'],
  ['client.entreprise@allbusiness', 'client_company', 'Client entreprise'],
  ['prestataire@allbusiness', 'provider', 'Prestataire'],
  ['vendeur@allbusiness', 'vendeur', 'Vendeur'],
  ['administrateur@allbusiness', 'admin', 'Administrateur principal'],
  ['agent@allbusiness', 'agent_call', "Agent du centre d'appel"],
  ['resp.operation@allbusiness', 'ops_manager', 'Responsable des opérations'],
  ['resp.financier@allbusiness', 'finance_validator', 'Responsable financier'],
];

let pass = 0;
let fail = 0;
const ok = (condition, label) => {
  if (condition) { pass += 1; console.log(`  OK  ${label}`); }
  else { fail += 1; console.log(`  FAIL ${label}`); }
};

async function request(path, token, options = {}) {
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body, headers: res.headers };
}

const tokens = {};
for (const [email, role, label] of accounts) {
  const res = await request('/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({ identifier: email, password: 'allbusiness' }),
  });
  const data = res.body?.data ?? res.body;
  tokens[email] = data?.accessToken;
  const roles = data?.user?.roles ?? data?.roles ?? [];
  ok(res.status === 200 && tokens[email] && roles.includes(role), `${label} — connexion ${email} (${res.status}, rôle ${role})`);
}

const admin = tokens['administrateur@allbusiness'];
const client = tokens['client@allbusiness'];
const company = tokens['client.entreprise@allbusiness'];
const provider = tokens['prestataire@allbusiness'];
const vendor = tokens['vendeur@allbusiness'];
const agent = tokens['agent@allbusiness'];
const ops = tokens['resp.operation@allbusiness'];
const fin = tokens['resp.financier@allbusiness'];

const simulations = await request('/simulations', admin);
const overview = simulations.body?.data ?? simulations.body;
ok(simulations.status === 200 && overview?.scenarios?.length === 5, `Scénarios admin visibles (${simulations.status}, ${overview?.scenarios?.length ?? 0}/5)`);
ok(overview?.globalProgress > 0, `Avancement global calculé : ${overview?.globalProgress}%`);
ok((overview?.scenarios ?? []).every((scenario) => Array.isArray(scenario.steps) && scenario.steps.length >= 4), 'Chaque scénario expose ses étapes');
const s4 = overview?.scenarios?.find((scenario) => scenario.number === 4);
ok(s4?.amounts?.commissionAmount === 140000 && s4?.amounts?.providerNet === 560000, 'Scénario 4 : 700 000 → commission 140 000 / net 560 000');
const forbidden = await request('/simulations', client);
ok(forbidden.status === 403, `Simulations interdites au client (${forbidden.status})`);

const clientRequests = await request('/requests', client);
const clientList = clientRequests.body?.data?.items ?? clientRequests.body?.items ?? [];
ok(clientRequests.status === 200 && clientList.some((r) => r.publicId === 'REQ-SIM-001'), 'Client : demande REQ-SIM-001 visible');
ok(clientList.some((r) => r.publicId === 'REQ-SIM-003'), 'Client : demande mission REQ-SIM-003 visible');
const detail = await request('/requests/REQ-SIM-001', client);
const detailData = detail.body?.data ?? detail.body;
ok(detailData?.budgetFcfa === 250000 && detailData?.history?.length >= 2, 'Client : budget et historique de la demande visibles');

const agentRequests = await request('/requests?scope=all', agent);
const agentList = agentRequests.body?.data?.items ?? agentRequests.body?.items ?? [];
ok(agentRequests.status === 200 && agentList.some((r) => r.publicId === 'REQ-SIM-001') && agentList.some((r) => r.publicId === 'REQ-SIM-002'), 'Agent : demandes 1 et 2 reçues');
const agentConversations = await request('/support/conversations', agent);
const agentConv = agentConversations.body?.data ?? agentConversations.body ?? [];
ok(agentConversations.status === 200 && agentConv.some((c) => c.publicId === 'CV-SIM-001'), 'Agent : conversation client CV-SIM-001 visible');
const agentMessages = await request('/support/conversations/CV-SIM-001/messages', agent);
const msgList = agentMessages.body?.data ?? agentMessages.body ?? [];
ok(agentMessages.status === 200 && msgList.length >= 3 && msgList.some((m) => m.isInternal), 'Agent : messages + note interne visibles');

const companyDetail = await request('/requests/REQ-SIM-002', company);
ok(companyDetail.status === 200, 'Entreprise : demande REQ-SIM-002 consultable');
const companyConversations = await request('/support/conversations', company);
const companyConv = companyConversations.body?.data ?? companyConversations.body ?? [];
ok(companyConversations.status === 200 && companyConv.some((c) => c.publicId === 'CV-SIM-002'), 'Entreprise : retour CV-SIM-002 visible');

const opsMissions = await request('/missions?scope=all', ops);
const opsList = opsMissions.body?.data?.items ?? opsMissions.body?.items ?? [];
ok(opsMissions.status === 200 && opsList.some((m) => m.publicId === 'MSI-SIM-003'), 'Opérations : mission MSI-SIM-003 visible');
const providerMissions = await request('/missions', provider);
const provList = providerMissions.body?.data?.items ?? providerMissions.body?.items ?? [];
ok(providerMissions.status === 200 && provList.some((m) => m.publicId === 'MSI-SIM-003'), 'Prestataire : mission attribuée visible');

const pdf = await fetch(`${API}/missions/MSI-SIM-003/order.pdf`, { headers: { Authorization: `Bearer ${provider}` } });
const pdfBytes = new Uint8Array(await pdf.arrayBuffer());
ok(pdf.status === 200 && pdf.headers.get('content-type')?.includes('application/pdf') && pdfBytes.length > 1000, `Ordre de mission PDF réel (${pdf.status}, ${pdfBytes.length} octets)`);
const pdfText = Buffer.from(pdfBytes).toString('latin1');
ok(pdfText.includes('ALL BUSINESS') && pdfText.includes('MSI-SIM-003'), 'PDF : marque ALL BUSINESS + numéro de mission');
const clientPdf = await fetch(`${API}/missions/MSI-SIM-003/order.pdf`, { headers: { Authorization: `Bearer ${client}` } });
ok(clientPdf.status === 200, 'PDF d’ordre de mission accessible au client');

const finPayouts = await request('/payouts?scope=all', fin);
const finList = finPayouts.body?.data?.items ?? finPayouts.body?.items ?? [];
ok(finPayouts.status === 200 && finList.some((p) => p.publicId === 'PO-SIM-004'), 'Responsable financier : reversement PO-SIM-004 visible');
const providerPayouts = await request('/payouts', provider);
const providerPayoutList = providerPayouts.body?.data?.items ?? providerPayouts.body?.items ?? [];
ok(providerPayouts.status === 200 && providerPayoutList.some((p) => p.publicId === 'PO-SIM-004'), 'Prestataire : ses reversements visibles');
const companyPayments = await request('/payments', company);
const companyPaymentList = companyPayments.body?.data?.items ?? companyPayments.body?.items ?? [];
ok(companyPayments.status === 200 && companyPaymentList.some((p) => String(p.publicId).startsWith('PAY-SIM-004')), 'Entreprise : paiements du scénario 4 visibles');

const vendorProducts = await request('/products?mine=1', vendor);
const vendorProductList = vendorProducts.body?.data ?? vendorProducts.body ?? [];
ok(vendorProducts.status === 200 && vendorProductList.some((p) => p.publicId === 'P-SIM-005' && p.status === 'pending_review'), 'Vendeur : annonce P-SIM-005 en attente visible');
const vendorNotifications = await request('/notifications', vendor);
const vendorNotif = vendorNotifications.body?.data?.items ?? vendorNotifications.body?.items ?? [];
ok(vendorNotifications.status === 200 && vendorNotif.some((n) => n.event === 'product.submitted'), 'Vendeur : notification de dépôt reçue');

console.log(`\nRésultat : ${pass} OK, ${fail} échec(s).`);
process.exit(fail === 0 ? 0 : 1);
