import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const assets = [
  ['nodes/PdfPost/pdfpost.svg', 'dist/nodes/PdfPost/pdfpost.svg'],
  ['nodes/PdfPost/PdfPost.node.json', 'dist/nodes/PdfPost/PdfPost.node.json'],
];

for (const [src, dest] of assets) {
  const from = resolve(process.cwd(), src);
  const to = resolve(process.cwd(), dest);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}
