const fs = require('fs');
const path = require('path');

function copyDir(src, dest) {
  if (!fs.existsSync(src)) {
    console.error('Source not found:', src);
    process.exit(1);
  }
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

const monacoVs = path.resolve(__dirname, '..', 'mv-web', 'node_modules', 'monaco-editor', 'min', 'vs');
const targetVs = path.resolve(__dirname, '..', 'mv-web', 'public', 'vs');

copyDir(monacoVs, targetVs);
console.log('Copied Monaco vs to:', targetVs);
