// c:\Users\H\Desktop\code\mvCode\scripts\copy-pdf-worker.js
const fs = require('fs');
const path = require('path');

try {
  // 定位 pdfjs-dist 的安装位置
  const pdfjsDistPath = path.dirname(require.resolve('pdfjs-dist/package.json'));
  // 源文件路径
  const pdfWorkerPath = path.join(pdfjsDistPath, 'build', 'pdf.worker.min.js');
  
  // 目标 public 目录
  const publicPath = path.resolve(__dirname, '..', 'mv-web', 'public');

  if (!fs.existsSync(publicPath)) {
    fs.mkdirSync(publicPath, { recursive: true });
  }

  // 目标文件路径
  const destPath = path.join(publicPath, 'pdf.worker.min.js');

  fs.copyFileSync(pdfWorkerPath, destPath);

  console.log(`✅ Successfully copied pdf.worker.min.js to ${destPath}`);
} catch (error) {
  console.error('❌ Error copying pdf.worker.min.js:', error);
  process.exit(1);
}