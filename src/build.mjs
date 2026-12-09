// 构建脚本：把 src/template.html + src/js/*.js + src/data/*.pdb 合成一个可双击打开的单文件 index.html
// 用法：node build.mjs            （输出 ../index.html）
//       node build.mjs --out X    （输出到指定路径）
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const outArg = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const outFile = outArg ? resolve(outArg) : resolve(here, '..', 'index.html');

/* the template was extracted from a session log with CRLF line endings: normalise so the output is uniformly LF */
const tpl = readFileSync(join(here, 'template.html'), 'utf8').replace(/\r\n/g, '\n');
const jsDir = join(here, 'js');
const files = readdirSync(jsDir).filter(f => f.endsWith('.js')).sort();
let js = '';
for (const f of files) {
  js += `\n/* ---- ${f} ---- */\n` + readFileSync(join(jsDir, f), 'utf8').replace(/\s+$/, '') + '\n';
}
const app = `(()=>{\n'use strict';\n${js}\n})();`;

const pdb = readFileSync(join(here, 'data', '3PTB.pdb'), 'utf8');
if (/<\/script/i.test(pdb)) throw new Error('PDB 数据里出现了 </script');

let html = tpl.replace('/*__APP_JS__*/', () => app).replace('__PDB_DATA__', () => pdb);
if (html.includes('__APP_JS__') || html.includes('__PDB_DATA__')) throw new Error('占位符没有被替换');

writeFileSync(outFile, html, 'utf8');
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`built ${outFile}  ${kb} KB  (${files.length} js modules: ${files.join(', ')})`);
