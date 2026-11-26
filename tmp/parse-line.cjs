const fs = require('fs');
const src = fs.readFileSync('frontend/src/features/public/HomePage.tsx', 'utf8');
const lines = src.split(/\r?\n/);
for (let i = 1; i <= lines.length; i++) {
  if (i === 560) {
    console.log('LINE', i, JSON.stringify(lines[i - 1]));
  }
}
console.log('TOTAL', lines.length);
