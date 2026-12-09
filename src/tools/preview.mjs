// 生成预览图：node preview.mjs <index.html> <out.png>
// 画面内容：3PTB 卡通 + 催化三联体（His57 / Asp102 / Ser195）黄色球棍 + 苯甲脒配体 + 两条距离测量
import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const html = resolve(process.argv[2]);
const outPng = resolve(process.argv[3]);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files'],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 }
});
const page = await browser.newPage();
page.on('pageerror', e => console.log(`[pageerror] ${e.message}`));
await page.goto(pathToFileURL(html).href + '?q=1.5', { waitUntil: 'load' });
await page.waitForFunction(() => document.documentElement.dataset.ready === '1', { timeout: 30000 });
await new Promise(r => setTimeout(r, 600));
await page.evaluate(async () => {
  const mv = window.__mv, a = mv.api, o = mv.scene.objs[0];
  const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  mv.opt.auto = false;
  const gid = (seq, name) => { const r = o.residues.find(x => x.kind === 0 && x.resSeq === seq); return o.gid0 + r.atoms.find(i => o.atoms[i].name === name); };
  a.selApply('resi 57+102+195', false);
  a.selColor('#facc15');
  a.selSetRep(2);
  a.selApply('none', false);
  a.setMode('dist'); a.clickAtom(gid(195, 'OG'), false); a.clickAtom(gid(57, 'NE2'), false);
  a.setMode('dist'); a.clickAtom(gid(189, 'OD2'), false);
  const ben = o.comps.find(c => c.kind === 1), n2 = ben.atoms.find(i => o.atoms[i].name === 'N2');
  a.clickAtom(o.gid0 + n2, false);
  mv.cam.yaw = 1.05; mv.cam.pitch = 0.22;
  a.fitView(false);
  mv.cam.dist *= 0.86;
  a.syncAllUI();
  await frame(); await frame();
});
await new Promise(r => setTimeout(r, 1200));
await page.screenshot({ path: outPng });
console.log('wrote', outPng);
await browser.close();
