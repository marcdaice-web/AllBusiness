#!/usr/bin/env node
/**
 * Déploie le service Render « all-business » et suit le déploiement en direct.
 *
 * Usage (une seule commande) :
 *   npm run deploy:render                 # déploie le dernier commit de la branche + suit + affiche les logs
 *   npm run deploy:render -- --status     # n'expédie rien : état du dernier déploiement + logs récents
 *   npm run deploy:render -- --no-logs    # déploie et suit, sans imprimer les logs
 *   npm run deploy:render -- --commit <sha> --clear-cache
 *
 * La clé API Render est lue dans cet ordre :
 *   1. variable d'environnement RENDER_API_KEY
 *   2. fichier .render-api-key à la racine du dépôt (ignoré par Git)
 * Le service peut être forcé avec RENDER_SERVICE_ID (défaut : résolu par nom).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://api.render.com/v1';
const SERVICE_NAME = process.env.RENDER_SERVICE_NAME || 'all-business';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TERMINAL = new Set([
  'live',
  'build_failed',
  'update_failed',
  'pre_deploy_failed',
  'canceled',
  'deactivated',
]);
const FAILED = new Set(['build_failed', 'update_failed', 'pre_deploy_failed', 'canceled']);

function readKey() {
  if (process.env.RENDER_API_KEY && process.env.RENDER_API_KEY.trim()) {
    return process.env.RENDER_API_KEY.trim();
  }
  const file = path.join(ROOT, '.render-api-key');
  if (fs.existsSync(file)) {
    const key = fs.readFileSync(file, 'utf8').replace(/\s+/g, '');
    if (key) return key;
  }
  console.error(
    [
      'Clé API Render introuvable.',
      '  → Dashboard Render : Account Settings → API Keys → Create API key (Services: Read, Deploys: Create)',
      `  → puis enregistre-la dans ${path.join(ROOT, '.render-api-key')} (fichier ignoré par Git)`,
      '    ou exporte RENDER_API_KEY dans le terminal.',
    ].join('\n'),
  );
  process.exit(2);
}

async function api(key, route, init = {}) {
  const res = await fetch(`${API}${route}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const detail = data && typeof data === 'object' && data.message ? data.message : text;
    throw new Error(`Render API ${res.status} sur ${route}: ${detail}`);
  }
  return data;
}

/** Les endpoints Render renvoient soit [ {service}, … ] soit { service, cursor }. */
function unwrap(items, field) {
  if (!Array.isArray(items)) return items?.[field] ? [items] : [];
  return items.map((item) => (item && item[field] ? item[field] : item));
}

async function resolveService(key) {
  if (process.env.RENDER_SERVICE_ID) return { id: process.env.RENDER_SERVICE_ID, name: SERVICE_NAME };
  const list = unwrap(await api(key, `/services?limit=100`), 'service');
  const service = list.find((s) => s && s.name === SERVICE_NAME);
  if (!service) {
    throw new Error(
      `Service "${SERVICE_NAME}" introuvable. Services visibles : ${list.map((s) => s?.name).join(', ') || '(aucun)'}`,
    );
  }
  return service;
}

async function resolveOwner(key, service) {
  if (service.ownerId) return service.ownerId;
  const owners = unwrap(await api(key, '/owners?limit=20'), 'owner');
  if (!owners.length) throw new Error('Aucun workspace (ownerId) accessible avec cette clé.');
  return owners[0].id;
}

const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('fr-FR', { hour12: false }) : '--:--:--');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function printLogs(key, ownerId, serviceId, from, to, maxPages = 10) {
  let start = from;
  let end = to;
  let printed = 0;
  for (let page = 0; page < maxPages; page += 1) {
    const qs = new URLSearchParams({
      ownerId,
      resource: serviceId,
      startTime: start,
      endTime: end,
      direction: 'forward',
      limit: '100',
    });
    const data = await api(key, `/logs?${qs.toString()}`);
    const logs = Array.isArray(data?.logs) ? data.logs : [];
    for (const entry of logs) {
      const msg = entry.message ?? entry.text ?? JSON.stringify(entry);
      console.log(`[${fmtTime(entry.timestamp)}] ${msg}`);
      printed += 1;
    }
    if (!data?.hasMore || !logs.length) break;
    start = data.nextStartTime ?? start;
    end = data.nextEndTime ?? end;
  }
  if (!printed) console.log('(aucun log sur la période)');
}

async function main() {
  const args = process.argv.slice(2);
  const has = (flag) => args.includes(flag);
  const valueOf = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };

  if (has('--help') || has('-h')) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
    return;
  }

  const key = readKey();
  const service = await resolveService(key);
  const ownerId = await resolveOwner(key, service);
  const serviceId = service.id;

  console.log(`Service : ${service.name || SERVICE_NAME} (${serviceId})`);

  const deploys = unwrap(await api(key, `/services/${serviceId}/deploys?limit=5`), 'deploy');
  const latest = deploys[0];
  if (latest) {
    console.log(
      `Dernier déploiement : ${latest.id} — ${latest.status} — ${latest.commit?.id?.slice(0, 7) ?? 'n/a'} ${latest.commit?.message ?? ''}`.trim(),
    );
  }

  if (has('--status')) {
    if (latest) {
      const from = latest.startedAt || latest.createdAt;
      console.log(`\n--- logs depuis ${fmtTime(from)} ---`);
      await printLogs(key, ownerId, serviceId, from, new Date().toISOString());
    }
    return;
  }

  const body = {};
  const commit = valueOf('--commit');
  if (commit) body.commitId = commit;
  if (has('--clear-cache')) body.clearCache = 'clear';

  const deploy = await api(key, `/services/${serviceId}/deploys`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const deployId = deploy.id;
  console.log(
    `Déploiement lancé : ${deployId} (${deploy.commit?.id?.slice(0, 7) ?? 'dernier commit de la branche'})`,
  );

  let status = deploy.status;
  let lastPrinted = '';
  const startedAt = new Date().toISOString();
  const deadline = Date.now() + 25 * 60 * 1000;

  while (!TERMINAL.has(status)) {
    if (Date.now() > deadline) {
      console.log(`\nToujours en cours après 25 min (statut : ${status}). Suivi interrompu.`);
      break;
    }
    await sleep(8000);
    const current = await api(key, `/services/${serviceId}/deploys/${deployId}`);
    status = current.status;
    if (status !== lastPrinted) {
      console.log(`  ${fmtTime(new Date().toISOString())}  ${status}`);
      lastPrinted = status;
    }
  }

  if (has('--no-logs')) {
    console.log(`\nStatut final : ${status}`);
    process.exitCode = FAILED.has(status) ? 1 : 0;
    return;
  }

  console.log(`\n--- logs du déploiement ---`);
  await printLogs(key, ownerId, serviceId, startedAt, new Date().toISOString());

  console.log(`\nStatut final : ${status}`);
  if (FAILED.has(status)) {
    console.error('Déploiement en échec — les logs ci-dessus contiennent la cause.');
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`Erreur : ${err.message}`);
  process.exitCode = 1;
});
