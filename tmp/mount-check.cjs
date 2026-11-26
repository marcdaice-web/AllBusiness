const { execSync } = require('child_process');

try {
  const out = execSync('node -e "require(\'puppeteer\')" 2>&1 || true', { encoding: 'utf8', stdio: 'pipe' });
  console.log('puppeteer check out:', out.slice(0, 500));
} catch (e) {
  console.log('puppeteer check error:', e.message.slice(0, 500));
}

// quick node require check
try {
  require.resolve('puppeteer');
  console.log('puppeteer resolve ok');
} catch (e) {
  console.log('puppeteer resolve fail:', e.code);
}
