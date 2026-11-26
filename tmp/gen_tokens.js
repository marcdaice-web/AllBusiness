const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const dotenvPath = path.resolve('backend/.env');
const env = {};
for (const line of fs.readFileSync(dotenvPath, 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2];
}
const secret = env.JWT_SECRET;
const payloads = [
  { sub:'U-DEV-SUP', sid:'S-DEV-SUP' },
  { sub:'U-DEV-KYC', sid:'S-DEV-KYC' },
  { sub:'U-DEV-FIN', sid:'S-DEV-FIN' },
  { sub:'U-DEV-VAL', sid:'S-DEV-VAL' },
  { sub:'U-DEV-OPS', sid:'S-DEV-OPS' },
];
for (const p of payloads) {
  const token = jwt.sign(p, secret, { expiresIn:'8h', issuer:'all-business' });
  console.log(p.sub + ' ' + token);
}
