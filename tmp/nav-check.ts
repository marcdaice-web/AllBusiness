import { navForRoles } from '../frontend/src/app/navigation';

const login = async (id: string): Promise<{ roles: string[]; permissions: string[] }> => {
  const r = await fetch('http://127.0.0.1:4000/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: id, password: 'allbusiness' }),
  });
  const j = (await r.json()) as { data: { user: { roles: string[]; permissions: string[] } } };
  return j.data.user;
};

const accounts = [
  'client.particulier@allbusiness',
  'client.entreprise@allbusiness',
  'vendeur@allbusiness',
  'prestataire@allbusiness',
  'agent.centre@allbusiness',
  'agentkyc@allbusiness',
  'resp.financier@allbusiness',
  'resp.operation@allbusiness',
  'admin@allbusiness',
];

async function main(): Promise<void> {
  for (const email of accounts) {
    const u = await login(email);
    const nav = navForRoles(u.roles, u.permissions);
    const items = nav.flatMap((g) => g.items.map((i) => i.to));
    const duplicates = items.filter((x, i) => items.indexOf(x) !== i);
    console.log(
      email.padEnd(36),
      '| items:', String(items.length).padStart(2),
      '| doublons:', duplicates.length ? duplicates.join(',') : 'aucun',
      '| publicites:', items.includes('/publicites'),
      '| profil:', items.filter((x) => x === '/profil').length,
      '| parametres:', items.filter((x) => x === '/parametres-compte').length,
    );
  }
}

void main();
