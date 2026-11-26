const fs = require('fs');
const path = require('path');

const APOSTROPHE_PATTERNS = [
  "l'écart", "l'administrateur", "l'utilisateur", "l'application", "l'instant",
  "l'examen", "l'historique", "l'espace", "l'attente", "l'opération",
  "l'activité", "l'agent", "d'accord", "d'abord", "jusqu'à", "qu'il",
  "qu'elle", "l'ordonnance", "l'ajustement", "l'approbation", "l'adhérent",
  "l'adresse", "l'objectif", "l'hiver", "l'été", "l'étranger", "l'équipe",
  "l'existence", "l'illusion", "l'action", "l'innovation", "l'instruction",
  "l'édition", "l'analyse", "l'ancien", "l'avenir", "l'épouse", "l'honneur",
  "l'hôpital", "l'île", "l'heure", "l'élève", "l'harmonie", "l'héros",
  "l'huître", "l'œuvre", "l'œil", "c'est", "qu'il", "qu'elle", "puisqu'il",
  "puisqu'elle", "l'on", "d'un", "d'une", "s'il", "s'il", "n'est",
  "m'est", "t'est", "l'école", "l'état", "l'œuf", "l'œillet",
  "l'été", "l'été", "l'été", "l'été", "l'été"
];

function fixFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf-8');
  let original = content;
  
  for (const pattern of APOSTROPHE_PATTERNS) {
    // Check if this pattern appears inside a single-quoted JS string
    // by looking at the context
    let idx = 0;
    while ((idx = content.indexOf(pattern, idx)) !== -1) {
      // Check if we're inside a single-quoted string
      // Count single quotes before this position
      const before = content.substring(Math.max(0, idx - 200), idx);
      const quoteCount = (before.match(/'/g) || []).length;
      
      // Also check if this is in a JSX attribute (double-quoted) or comment
      const lineStart = content.lastIndexOf('\n', idx) + 1;
      const line = content.substring(lineStart, content.indexOf('\n', idx));
      
      // Skip if in a JSX double-quoted attribute or template literal
      if (line.includes('="') || line.includes("='") || line.includes('`')) {
        idx += pattern.length;
        continue;
      }
      
      // Skip if in a comment
      if (line.trim().startsWith('//') || line.trim().startsWith('/*')) {
        idx += pattern.length;
        continue;
      }
      
      // If odd number of quotes before, we're inside a single-quoted string
      if (quoteCount % 2 === 1) {
        // Escape the apostrophe
        content = content.substring(0, idx) + pattern.replace("'", "\\'") + content.substring(idx + pattern.length);
        idx += pattern.length + 2; // skip past the escaped version
      } else {
        idx += pattern.length;
      }
    }
  }
  
  if (content !== original) {
    fs.writeFileSync(filePath, content, 'utf-8');
    return true;
  }
  return false;
}

const srcDir = 'src';
let totalFixed = 0;
function walkDir(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath);
    } else if (entry.isFile() && (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts'))) {
      if (fixFile(fullPath)) {
        console.log('Fixed: ' + path.relative('src', fullPath));
        totalFixed++;
      }
    }
  }
}

walkDir(srcDir);
console.log('Total files fixed: ' + totalFixed);
