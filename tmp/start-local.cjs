const { spawn } = require('child_process');
const path = require('path');

const backend = spawn('npm', ['run', 'dev'], { cwd: path.resolve(__dirname, '..', 'backend'), shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
const frontend = spawn('npm', ['run', 'dev'], { cwd: path.resolve(__dirname, '..', 'frontend'), shell: true, stdio: ['ignore', 'pipe', 'pipe'] });

const lines = new Map();
backend.stdout.on('data', d => lines.set('backend-out', String(d)));
backend.stderr.on('data', d => lines.set('backend-err', String(d)));
frontend.stdout.on('data', d => lines.set('frontend-out', String(d)));
frontend.stderr.on('data', d => lines.set('frontend-err', String(d)));

process.stdout.write('[local] démarrage backend + frontend en local...\n');

let triedBackend = false;
let triedFrontend = false;

function printLogs(tag) {
  const l = lines.get(tag);
  if (l) process.stdout.write(`[${tag}]\n${l}\n`);
}

async function waitHealthy(timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await new Promise(r => setTimeout(r, 1500));
    const backendOk = await fetch('http://127.0.0.1:4000/api/v1/health').then(r => r.ok).catch(() => false);
    const frontendOk = await fetch('http://127.0.0.1:5170/').then(r => r.ok).catch(() => false);
    const proxyOk = await fetch('http://127.0.0.1:5170/api/v1/health', { headers: { Accept: 'application/json' } }).then(r => r.ok).catch(() => false);
    if (backendOk) {
      process.stdout.write(`[ok] backend http://127.0.0.1:4000/api/v1/health -> 200\n`);
      if (!triedBackend) {
        triedBackend = true;
        printLogs('backend-out');
        printLogs('backend-err');
      }
    }
    if (frontendOk) {
      process.stdout.write(`[ok] frontend http://127.0.0.1:5170/ -> 200\n`);
      if (!triedFrontend) {
        triedFrontend = true;
        printLogs('frontend-out');
        printLogs('frontend-err');
      }
    }
    if (backendOk && frontendOk && proxyOk) {
      process.stdout.write(`[ok] proxy http://127.0.0.1:5170/api/v1/health -> 200\n`);
      return true;
    }
  }
  return false;
}

(async () => {
  const ok = await waitHealthy();
  if (!ok) {
    process.stdout.write('[erreur] l’un des deux services n’a pas répondu dans le délai.\n');
    printLogs('backend-out');
    printLogs('backend-err');
    printLogs('frontend-out');
    printLogs('frontend-err');
    backend.kill();
    frontend.kill();
    process.exit(1);
  }

  const showcase = await fetch('http://127.0.0.1:5170/api/v1/products/public', { headers: { Accept: 'application/json' } }).then(r => r.json()).catch(() => null);
  process.stdout.write(`[api] /products/public -> ${Array.isArray(showcase) ? `${showcase.length} produits` : showcase}\n`);

  process.stdout.write('[local] les deux services répondent correctement.\n');
  process.exit(0);
})();
