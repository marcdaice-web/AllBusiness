// Lancement simultané back-end + front-end : `npm run dev` à la racine.
// Les lancements séparés restent disponibles : `npm run dev:backend` / `npm run dev:frontend`.
// Sorties préfixées [back] / [front] ; la fermeture de l'un arrête l'autre (Ctrl+C inclus).
import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const targets = [
  { tag: 'back', args: ['run', 'dev:backend'] },
  { tag: 'front', args: ['run', 'dev:frontend'] },
];

const children = [];
let shuttingDown = false;

function prefix(tag, chunk, stream) {
  const text = chunk.toString();
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '') continue;
    stream.write(`[${tag}] ${line}\n`);
  }
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      try { child.kill('SIGTERM'); } catch { /* déjà arrêté */ }
    }
  }
  setTimeout(() => process.exit(code), 400).unref();
}

for (const { tag, args } of targets) {
  const child = spawn(npmCmd, args, { shell: isWin, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  child.stdout.on('data', (c) => prefix(tag, c, process.stdout));
  child.stderr.on('data', (c) => prefix(tag, c, process.stderr));
  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      process.stdout.write(`[${tag}] arrêté (${signal ?? code}) — arrêt de l'autre service.\n`);
      shutdown(code ?? 0);
    }
  });
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => shutdown(0));
}

process.stdout.write('[dev] Back-end (API) + front-end (Vite) démarrés — Ctrl+C pour tout arrêter.\n');
