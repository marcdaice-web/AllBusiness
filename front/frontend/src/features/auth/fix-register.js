const fs = require('fs');
const p = 'frontend/src/features/auth/RegisterPage.tsx';
let s = fs.readFileSync(p, 'utf8');

const replacements = [
  [
    '            <Button type="submit" disabled={busy || !accountType || !accepted}>\n            {busy ? \'Inscription…\' : \'Continuer\'}\n          </Button>          <p className="auth-card__footer">',
    '            <Button type="submit" disabled={busy || !accountType || !accepted}>\n              {busy ? \'Inscription…\' : \'Continuer\'}\n            </Button>\n\n            <p className="auth-card__footer">'
  ],
  [
    '            Au moins 10 caractères, avec une majuscule et un chiffre.\n                  </p>\n                </>\n              )\n            }\n            </>\n          )\n\n          {/* Mentions légales',
    '            Au moins 10 caractères, avec une majuscule et un chiffre.\n                  </p>\n                </>\n              )\n            }\n          )\n\n          {/* Mentions légales'
  ]
];

let applied = 0;
for (const [from, to] of replacements) {
  const idx = s.indexOf(from);
  if (idx !== -1) {
    s = s.slice(0, idx) + to + s.slice(idx + from.length);
    applied++;
    console.log('applied replacement', applied);
  } else {
    console.log('NOT FOUND for:\n' + from.split('\n').map(l => '  ' + l).join('\n'));
  }
}

fs.writeFileSync(p, s, 'utf8');
console.log('done, applied =', applied);
