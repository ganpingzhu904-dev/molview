// 完整功能验证（无头 Chrome）：node verify.mjs <index.html> <截图输出目录> [2PTN.pdb]
// 依赖 puppeteer-core（npm i puppeteer-core）；Chrome 路径可用环境变量 CHROME_PATH 指定。
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const html = resolve(process.argv[2]);
const out = resolve(process.argv[3]);
const pdb2Path = process.argv[4] || resolve(here, '..', 'data', '2PTN.pdb');
mkdirSync(out, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--allow-file-access-from-files', '--window-size=1440,900'],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 }
});
const page = await browser.newPage();
const logs = [];
page.on('console', m => { const t = m.text(); if (!/GPU stall due to ReadPixels/.test(t)) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}`));

const R = [];
const check = (name, ok, detail = '') => { R.push({ name, ok: !!ok, detail: String(detail) }); console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail !== '' ? '  — ' + detail : '')); };
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const settle = async (ms = 250) => { await ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await new Promise(r => setTimeout(r, ms)); };
const shot = async name => { await settle(350); await page.screenshot({ path: resolve(out, name + '.png') }); };
/* clear every per-atom override so that one test cannot leak into the next */
const resetState = () => ev(() => {
  const mv = window.__mv;
  for (const o of mv.scene.objs) { o.repOv.fill(0); o.hidden.fill(0); o.colSet.fill(0); for (const c of o.comps) c.rep = 'auto'; o.visible = true; }
  mv.api.selApply('none', false); mv.api.rebuild(); mv.api.refreshColors(); mv.api.syncAllUI();
});

await page.goto(pathToFileURL(html).href + '?q=1', { waitUntil: 'load' });
await page.waitForFunction(() => document.documentElement.dataset.ready === '1', { timeout: 30000 });
await settle(500);

/* ---------- 1. 初始化 ---------- */
const init = await ev(() => {
  const mv = window.__mv, o = mv.scene.objs[0];
  const ss = { H: 0, E: 0, C: 0 };
  for (const r of o.residues) if (r.kind === 0) ss[r.ss]++;
  return {
    ready: document.documentElement.dataset.ready, jserror: document.documentElement.dataset.jserror || '',
    name: o.name, atoms: o.atoms.length, res: o.residues.length, bonds: o.bonds.length, hb: o.hbonds.length,
    comps: o.comps.map(c => ({ name: c.name, kind: c.kind, nres: c.res.length, natoms: c.atoms.length })), ss, stats: mv.stats
  };
});
check('初始化完成且无 JS 报错', init.ready === '1' && !init.jserror, init.jserror);
check('内置结构为 3PTB（胰蛋白酶 + 苯甲脒）', init.name === '3PTB' && init.res === 223 + 64 && init.atoms === 1701, `${init.atoms} 原子 / ${init.res} 残基（含水和配体）/ ${init.bonds} 键`);
check('组件拆分：蛋白链 / 钙离子 / 配体 BEN / 水', init.comps.length === 4 && init.comps[0].kind === 0 && init.comps[0].natoms === 1629 && init.comps[1].kind === 3 && init.comps[2].kind === 1 && init.comps[2].name.startsWith('BEN') && init.comps[3].kind === 2, JSON.stringify(init.comps));
check('默认形态：卡通 1 个网格 + 配体球棍', init.stats.meshes === 1 && init.stats.spheres === 10 && init.stats.cyls === 9, JSON.stringify(init.stats));
check('二级结构来自 HELIX/SHEET 记录（β 桶蛋白）', init.ss.H > 20 && init.ss.E > 50 && init.ss.H + init.ss.E + init.ss.C === 223, JSON.stringify(init.ss));
const ctr = await ev(() => { const mv = window.__mv, c = mv.canvas, p = mv.api.project(mv.bounds.c); return { p, w: c.clientWidth, h: c.clientHeight }; });
check('视图居中：场景中心投影到画布中心', Math.abs(ctr.p[0] - ctr.w / 2) < 1 && Math.abs(ctr.p[1] - ctr.h / 2) < 1, `(${ctr.p[0].toFixed(1)}, ${ctr.p[1].toFixed(1)}) / 画布 ${ctr.w}×${ctr.h}`);
await shot('v01-default');

/* ---------- 2. 选择语法 ---------- */
const sel = await ev(() => {
  const mv = window.__mv, a = mv.api, o = mv.scene.objs[0];
  const resAtoms = f => o.residues.filter(r => r.kind === 0 && f(r)).reduce((n, r) => n + r.atoms.length, 0);
  const out = {};
  out.r57 = a.selApply('resi 57', false);
  out.r57_102 = a.selApply('resi 57+102', false);
  out.r57ca = a.selApply('resi 57 and name CA', false);
  out.nonpoly = a.selApply('not (polymer or water)', false);
  out.lig = a.selApply('ligand', false);
  out.ben189 = a.selApply('resn BEN or resi 189', false);
  out.ssH = a.selApply('ss H', false);
  out.range = a.selApply('resi 16-25', false);
  out.obj = a.selApply('object 3PTB and elem O and resi 195', false);
  out.notH = a.selApply('polymer and not ss H', false);
  try { a.selApply('resi', false); out.bad = ''; } catch (e) { out.bad = e.message; }
  out.n57 = resAtoms(r => r.resSeq === 57); out.n102 = resAtoms(r => r.resSeq === 102); out.n16_25 = resAtoms(r => r.resSeq >= 16 && r.resSeq <= 25);
  out.n189 = resAtoms(r => r.resSeq === 189); out.nH = resAtoms(r => r.ss === 'H'); out.nNotH = resAtoms(r => r.ss !== 'H');
  out.n195O = o.residues.filter(r => r.kind === 0 && r.resSeq === 195).reduce((n, r) => n + r.atoms.filter(ai => o.atoms[ai].el === 'O').length, 0);
  a.selApply('none', false);
  return out;
});
check('resi 57 / 57+102 / 16-25', sel.r57 === sel.n57 && sel.r57_102 === sel.n57 + sel.n102 && sel.range === sel.n16_25, `57→${sel.r57}, 57+102→${sel.r57_102}, 16-25→${sel.range}`);
check('and / or / not / 括号', sel.r57ca === 1 && sel.nonpoly === 10 && sel.lig === 9 && sel.ben189 === 9 + sel.n189 && sel.obj === sel.n195O && sel.notH === sel.nNotH, `57的CA→${sel.r57ca}, 非蛋白非水→${sel.nonpoly}, 配体→${sel.lig}, BEN或189→${sel.ben189}, 195的O→${sel.obj}, 蛋白且非螺旋→${sel.notH}`);
check('ss H 选择全部螺旋残基', sel.ssH === sel.nH && sel.ssH > 150, `${sel.ssH} 原子 / ${sel.nH}`);
check('语法错误会给出提示', /resi/.test(sel.bad), sel.bad);

/* ---------- 3. 标色 / 彩虹 / 隐藏 / 选区形态 ---------- */
const col = await ev(() => {
  const mv = window.__mv, a = mv.api, o = mv.scene.objs[0];
  const res = s => o.residues.find(x => x.kind === 0 && x.resSeq === s);
  a.selApply('resi 57+102+195', false);
  a.selColor('#facc15');
  const set = [57, 102, 195].every(s => o.colSet[res(s).ca] === 1);
  a.selRainbow();
  const rb = o.colSet[res(57).ca] === 1 && o.colSet[res(195).ca] === 1;
  a.selClearColor();
  const cl = [57, 102, 195].every(s => o.colSet[res(s).ca] === 0);
  a.selApply('resi 57+102+195', false);
  const before = mv.stats.spheres;
  a.selSetRep(2);
  const after = mv.stats.spheres;
  a.selApply('resi 40-45', false);
  a.selHide(true);
  const hid = o.residues.filter(r => r.kind === 0 && r.resSeq >= 40 && r.resSeq <= 45).every(r => r.atoms.every(ai => o.hidden[ai] === 1));
  a.selHide(false);
  const shown = o.residues.filter(r => r.kind === 0 && r.resSeq >= 40 && r.resSeq <= 45).every(r => r.atoms.every(ai => o.hidden[ai] === 0));
  return { set, rb, cl, before, after, hid, shown };
});
check('标色 / 彩虹 / 去色', col.set && col.rb && col.cl, JSON.stringify(col));
check('选区显示为球棍（叠加在卡通上）', col.after > col.before && col.before === 10, `球 ${col.before} → ${col.after}`);
check('隐藏 / 显示选区', col.hid && col.shown);
await ev(() => { const a = window.__mv.api; a.selApply('resi 57+102+195', false); a.selColor('#facc15'); a.selSetRep(2); a.selApply('resi 40-45', false); a.selRainbow(); });
await shot('v02-selection-color');
await resetState();

/* ---------- 4. 测量 ---------- */
const meas = await ev(() => {
  const mv = window.__mv, a = mv.api, o = mv.scene.objs[0];
  const gid = (seq, name) => { const r = o.residues.find(x => x.kind === 0 && x.resSeq === seq); const ai = r.atoms.find(i => o.atoms[i].name === name); return ai === undefined ? -1 : o.gid0 + ai; };
  const out = {};
  // 催化三联体：Ser195 OG ··· His57 NE2，His57 ND1 ··· Asp102 OD2
  a.setMode('dist'); a.clickAtom(gid(195, 'OG'), false); a.clickAtom(gid(57, 'NE2'), false);
  out.m1 = mv.measures.length; out.d1 = a.measText(mv.measures[0]);
  a.setMode('dist'); a.clickAtom(gid(57, 'ND1'), false); a.clickAtom(gid(102, 'OD2'), false);
  out.m2 = mv.measures.length; out.d2 = a.measText(mv.measures[1]);
  a.setMode('angle'); a.clickAtom(gid(195, 'OG'), false); a.clickAtom(gid(195, 'CB'), false); a.clickAtom(gid(195, 'CA'), false);
  out.m3 = mv.measures.length; out.ang = a.measText(mv.measures[2]);
  a.setMode('dihedral'); for (const [s, n] of [[195, 'N'], [195, 'CA'], [195, 'CB'], [195, 'OG']]) a.clickAtom(gid(s, n), false);
  out.m4 = mv.measures.length; out.dih = a.measText(mv.measures[3]);
  out.mode = mv.opt.mode; out.labels = document.querySelectorAll('#labels .lbl').length; out.rows = document.querySelectorAll('#mlist .mrow').length;
  a.selApply('resi 189', false); a.nearLigand();
  out.m5 = mv.measures.length; out.near = a.measText(mv.measures[4]); out.nearDesc = mv.measures[4].gids.map(g => { const x = a.atomOfGid(g); return x.name + x.resName + x.resSeq; });
  a.ligandContacts(4);
  out.contacts = [...document.querySelectorAll('#contactOut [data-ri]')].map(e => e.textContent);
  out.selAfterContacts = mv.sel.size;
  a.selApply('none', false);
  return out;
});
check('距离测量（Ser195 OG–His57 NE2）', meas.m1 === 1 && parseFloat(meas.d1) > 2.4 && parseFloat(meas.d1) < 3.4, meas.d1);
check('距离测量（His57 ND1–Asp102 OD2）', meas.m2 === 2 && parseFloat(meas.d2) > 2.4 && parseFloat(meas.d2) < 3.4, meas.d2);
check('角度测量', meas.m3 === 3 && parseFloat(meas.ang) > 90 && parseFloat(meas.ang) < 130, meas.ang);
check('二面角测量', meas.m4 === 4 && Math.abs(parseFloat(meas.dih)) <= 180, meas.dih);
check('测量完成后回到选择模式，标签与列表同步', meas.mode === 'select' && meas.labels === 4 && meas.rows === 4, `labels=${meas.labels} rows=${meas.rows}`);
check('选区→配体最近距离（Asp189）', meas.m5 === 5 && parseFloat(meas.near) > 2.4 && parseFloat(meas.near) < 3.5, meas.near + '  ' + meas.nearDesc.join('↔'));
check('配体 4 Å 接触残基含 Asp189 / Ser195 / Gly219（苯甲脒结合口袋）', meas.contacts.some(t => /ASP A189/.test(t)) && meas.contacts.some(t => /SER A195/.test(t)) && meas.contacts.some(t => /GLY A219/.test(t)) && meas.contacts.every(t => parseFloat(t.split('·')[1]) < 4), meas.contacts.join(' | '));
await shot('v03-measure');

/* ---------- 5. 五种形态 + 拾取 ---------- */
const reps = await ev(() => {
  const mv = window.__mv, a = mv.api, o = mv.scene.objs[0], out = {};
  o.comps[0].rep = 'sticks'; a.rebuild(); out.sticks = { ...mv.stats };
  o.comps[0].rep = 'lines'; a.rebuild(); out.lines = { ...mv.stats };
  o.comps[0].rep = 'spheres'; a.rebuild(); out.spheres = { ...mv.stats };
  return out;
});
check('球棍形态', reps.sticks.spheres === 1629 + 10 && reps.sticks.cyls > 1600 && reps.sticks.meshes === 0, JSON.stringify(reps.sticks));
check('线形态', reps.lines.spheres === 10 && reps.lines.cyls > 1600, JSON.stringify(reps.lines));
check('空间填充形态', reps.spheres.spheres === 1629 + 10 && reps.spheres.cyls === 9, JSON.stringify(reps.spheres));
await shot('v04-spheres');
const pick = await ev(async () => {
  const mv = window.__mv, a = mv.api, o = mv.scene.objs[0];
  const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  mv.opt.auto = false;
  o.comps[0].rep = 'hidden'; a.rebuild();
  const lig = o.comps.find(c => c.kind === 1), ai = lig.atoms[0], at = o.atoms[ai];
  const hits = [];
  for (const yaw of [0, 0.7, 1.57, 2.4, 3.14, 4.0, 5.0]) {
    mv.cam.yaw = yaw; a.fitView(false);
    await frame();
    const p = a.project([at.x, at.y, at.z]);
    hits.push(a.pick(p[0], p[1]) === o.gid0 + ai);
  }
  return { want: at.name + at.resName + at.resSeq, hits, empty: a.pick(5, 5) };
});
check('拾取：7 个视角下点击配体原子都命中该原子，点空白处不命中', pick.hits.every(Boolean) && pick.empty === -1, `${pick.want} → ${pick.hits.filter(Boolean).length}/7`);
const t0 = Date.now();
const surf = await ev(() => { const mv = window.__mv, a = mv.api, o = mv.scene.objs[0]; o.comps[0].rep = 'surface'; a.rebuild(); return { ...mv.stats }; });
const surfMs = Date.now() - t0;
check('溶剂排斥表面（1.4 Å 探针）', surf.meshes === 1 && surf.tris > 20000 && surf.spheres === 10, `${surf.tris} 三角形, ${surfMs} ms`);
await shot('v05-surface');
const pickS = await ev(() => {
  const mv = window.__mv, a = mv.api, o = mv.scene.objs[0];
  const c = mv.bounds.c, p = a.project(c), g = a.pick(p[0], p[1]);
  const at = g >= 0 ? a.atomOfGid(g) : null;
  return { g, atom: at ? at.resName + at.resSeq : null, kind: at ? at.kind : -1 };
});
check('拾取：点击表面返回所属原子', pickS.g >= 0 && pickS.kind === 0, pickS.atom);
await ev(() => { window.__mv.opt.surfOp = 0.45; window.__mv.api.redraw(); });
await shot('v06-surface-transparent');
await resetState();

/* ---------- 6. 叠合 ---------- */
if (pdb2Path && existsSync(pdb2Path)) {
  const pdb2 = readFileSync(pdb2Path, 'utf8');
  const al = await ev((t) => {
    const mv = window.__mv, a = mv.api;
    const o = a.loadText(t, '2PTN', false).o;
    const ref = mv.scene.objs[0];
    const cen = x => { const c = x.comps.find(k => k.kind === 0); let s = [0, 0, 0], n = 0; for (const ri of c.res) { const at = x.atoms[x.residues[ri].ca]; if (!at) continue; s[0] += at.x; s[1] += at.y; s[2] += at.z; n++; } return s.map(v => v / n); };
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const before = dist(cen(o), cen(ref));
    const r = a.alignObjects(ref, o);
    const after = dist(cen(o), cen(ref));
    a.fitView(false);
    return { n: r.n, rmsd: r.rmsd, id: r.identity, total: r.total, before, after, objs: mv.scene.objs.length, name: o.name, refName: ref.name };
  }, pdb2);
  check('叠合 2PTN → 3PTB', al.objs === 2 && al.rmsd < 1.0 && al.n > 200 && al.after < al.before && al.after < 0.5, `对齐 ${al.n}/${al.total} 残基, RMSD ${al.rmsd.toFixed(3)} Å, 序列一致 ${(al.id * 100).toFixed(0)}%, Cα 质心距 ${al.before.toFixed(2)} → ${al.after.toFixed(2)} Å`);
  await shot('v07-aligned');
  const ui = await ev(() => {
    document.querySelector('.tab[data-tab=align]').click();
    const refSel = document.querySelector('#alnRef').value, mobSel = document.querySelector('#alnMob').value;
    document.querySelector('#btnAlign').click();
    return new Promise(res => setTimeout(() => res({ refSel, mobSel, n: document.querySelector('#alnN').textContent, rmsd: document.querySelector('#alnRmsd').textContent, id: document.querySelector('#alnId').textContent, box: document.querySelector('#alnBox').textContent.length, hidden: document.querySelector('#alnStats').hidden }), 500));
  });
  check('叠合面板默认选中「参考=3PTB、移动=2PTN」，显示统计与比对文本', ui.refSel === '0' && ui.mobSel === '1' && !ui.hidden && parseFloat(ui.rmsd) < 1 && ui.box > 100, `${ui.n} 残基, RMSD ${ui.rmsd}, 一致 ${ui.id}, 比对文本 ${ui.box} 字符`);
  const reset = await ev(() => {
    const mv = window.__mv;
    document.querySelector('#btnAlignReset').click();
    const o = mv.scene.objs[1];
    const cen = x => { const c = x.comps.find(k => k.kind === 0); let s = [0, 0, 0], n = 0; for (const ri of c.res) { const at = x.atoms[x.residues[ri].ca]; if (!at) continue; s[0] += at.x; s[1] += at.y; s[2] += at.z; n++; } return s.map(v => v / n); };
    const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    return { orig: !!o.orig, d: d(cen(o), cen(mv.scene.objs[0])), hidden: document.querySelector('#alnStats').hidden };
  });
  check('重置位置', reset.orig === false && Math.abs(reset.d - al.before) < 1e-3 && reset.hidden, `Cα 质心距回到 ${reset.d.toFixed(2)} Å（叠合前 ${al.before.toFixed(2)} Å）`);
  await ev(() => { const mv = window.__mv, a = mv.api; a.alignObjects(mv.scene.objs[0], mv.scene.objs[1]); a.fitView(false); });
} else check('叠合 2PTN → 3PTB', false, '缺少 2PTN.pdb');

/* ---------- 7. 剖切 ---------- */
const slab = await ev(() => {
  const mv = window.__mv, a = mv.api;
  a.fitView(false);
  a.slabSet(-3, 3);
  const p1 = JSON.stringify(a.slabPlanes());
  mv.cam.yaw += 0.8;
  const p2 = JSON.stringify(a.slabPlanes());
  a.slabFreeze(true);
  const p3 = JSON.stringify(a.slabPlanes());
  mv.cam.yaw += 0.8;
  const p4 = JSON.stringify(a.slabPlanes());
  a.slabFreeze(false);
  mv.cam.yaw += 0.8;
  const p5 = JSON.stringify(a.slabPlanes());
  mv.cam.yaw -= 2.4;
  return { on: mv.slab.on, range: mv.slab.range, moved: p1 !== p2, frozen: p3 === p4, thawed: p4 !== p5 };
});
check('剖切面随视角移动，冻结后固定在空间，解冻后继续跟随', slab.on && slab.moved && slab.frozen && slab.thawed, `范围 ±${slab.range} Å`);
await ev(() => { window.__mv.api.slabSet(-3, 3); });
await shot('v08-slab');
const shotData = await ev(() => { const c = window.__mv.api.composeShot(); return { w: c.width, h: c.height, url: c.toDataURL('image/png') }; });
writeFileSync(resolve(out, 'v09-compose-shot.png'), Buffer.from(shotData.url.split(',')[1], 'base64'));
check('带标注截图', shotData.w > 1000 && shotData.url.length > 100000, `${shotData.w}×${shotData.h}, ${(shotData.url.length / 1024).toFixed(0)} KB base64`);
await ev(() => { const mv = window.__mv; mv.api.slabSet(-mv.slab.range, mv.slab.range); mv.api.fitView(false); });

/* ---------- 8. 鼠标 / 键盘 / 界面 ---------- */
const cam0 = await ev(() => ({ yaw: window.__mv.cam.yaw, dist: window.__mv.cam.dist }));
await page.mouse.move(720, 470); await page.mouse.down(); await page.mouse.move(820, 500, { steps: 6 }); await page.mouse.up();
await page.mouse.wheel({ deltaY: -300 });
await settle();
const cam1 = await ev(() => ({ yaw: window.__mv.cam.yaw, dist: window.__mv.cam.dist }));
check('拖拽旋转 / 滚轮缩放', Math.abs(cam1.yaw - cam0.yaw) > 0.3 && cam1.dist < cam0.dist, `yaw ${cam0.yaw.toFixed(2)}→${cam1.yaw.toFixed(2)}, dist ${cam0.dist.toFixed(1)}→${cam1.dist.toFixed(1)}`);
await page.mouse.move(722, 468); await settle(500);
const tipTxt = await ev(() => { const t = document.querySelector('#tip'); return t.hidden ? '' : t.textContent; });
check('悬停提示', tipTxt.length > 5, tipTxt.slice(0, 70));
await page.keyboard.press('Escape');
await page.keyboard.press('t');
const th = await ev(() => ({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.documentElement).getPropertyValue('--stage2').trim() }));
check('T 键切换浅色主题', th.theme === 'light', th.bg);
await shot('v10-light');
await page.keyboard.press('t');
await page.keyboard.press('r');
const seqClick = await ev(() => {
  const mv = window.__mv, o = mv.scene.objs[mv.scene.active];
  const b = document.querySelectorAll('#seq .res')[56];
  const r = o.residues[+b.dataset.ri];
  b.click();
  return { sel: mv.sel.size, chips: [...document.querySelectorAll('#selChips span')].map(e => e.textContent), want: r.resName + ' ' + r.chain + r.resSeq, n: r.atoms.length };
});
check('点击序列字母选中对应残基', seqClick.sel === seqClick.n && seqClick.chips.includes(seqClick.want), `${seqClick.want} → 已选 ${seqClick.sel} 个原子`);
await ev(() => window.__mv.api.selApply('none', false));
const tab = await ev(() => {
  document.querySelector('.tab[data-tab=select]').click();
  const i = document.querySelector('#selExpr'); i.value = 'object 2PTN and resi 57+102'; document.querySelector('#btnSelApply').click();
  const n = window.__mv.sel.size;
  document.querySelector('#btnSelSave').click();
  const rows = document.querySelectorAll('#selList .selrow').length;
  document.querySelector('#selList .sname').click();
  const again = window.__mv.sel.size;
  document.querySelector('#selList [data-act=del]').click();
  document.querySelector('#btnClearSel').click();
  return { n, rows, again, after: window.__mv.sel.size, rowsAfter: document.querySelectorAll('#selList .selrow').length };
});
check('选择面板：表达式 / 保存为命名选择 / 重新选中 / 删除 / 清空', tab.n === 18 && tab.rows === 1 && tab.again === 18 && tab.after === 0 && tab.rowsAfter === 0, JSON.stringify(tab));
const dom = await ev(() => {
  const mv = window.__mv;
  const selEl = document.querySelector('#objList .obj .grp select.rep');
  const name = selEl.closest('.grp').querySelector('.gname').textContent;
  selEl.value = 'lines'; selEl.dispatchEvent(new Event('change', { bubbles: true }));
  const st = { ...mv.stats };
  selEl.value = 'cartoon'; selEl.dispatchEvent(new Event('change', { bubbles: true }));
  return { name, st, back: mv.stats.meshes, rep: mv.scene.objs[0].comps[0].rep };
});
check('对象列表里切换组件形态', dom.name === '链 A' && dom.st.meshes === 1 && dom.st.spheres === 11 && dom.back === 2 && dom.rep === 'cartoon', `${dom.name} → 线：${JSON.stringify(dom.st)}；→ 卡通：网格 ${dom.back}`);

/* ---------- 9. 联网载入（可选） ---------- */
try {
  await ev(() => { const mv = window.__mv; const o = mv.scene.objs.find(x => x.name === '2PTN'); if (o) { mv.api.removeObject(o); mv.api.syncAllUI(); } });
  await page.click('#btnDemo');
  await page.waitForFunction(() => window.__mv.scene.objs.length >= 2 || /失败/.test(document.querySelector('#toasts').textContent), { timeout: 60000 });
  await settle(600);
  const net = await ev(() => ({ objs: window.__mv.scene.objs.map(o => o.name), toasts: document.querySelector('#toasts').textContent, stats: document.querySelector('#alnN').textContent, rmsd: document.querySelector('#alnRmsd').textContent }));
  if (/失败/.test(net.toasts)) console.log('SKIP  联网示例：' + net.toasts);
  else check('示例按钮：联网载入 2PTN 并叠合', net.objs.length >= 2 && net.objs.includes('2PTN') && parseFloat(net.rmsd) < 1, `${net.objs.join('+')} · ${net.stats} 残基 · RMSD ${net.rmsd}`);
} catch (e) { console.log('SKIP  联网示例（网络不可用或超时）：' + e.message); }

/* ---------- 9b. AlphaFold 载入（可选） ---------- */
try {
  await ev(() => { const i = document.querySelector('#uniprot'); i.value = 'P00760'; document.querySelector('#btnAF').click(); });
  await page.waitForFunction(() => window.__mv.scene.objs.some(o => o.name === 'AF-P00760') || /失败/.test(document.querySelector('#toasts').textContent), { timeout: 60000 });
  await settle(400);
  const af = await ev(() => { const mv = window.__mv, o = mv.scene.objs.find(x => x.name === 'AF-P00760'); return { ok: !!o, atoms: o ? o.atoms.length : 0, res: o ? o.residues.length : 0, toasts: document.querySelector('#toasts').textContent, bmax: o ? o.bmax : 0 }; });
  if (!af.ok) console.log('SKIP  AlphaFold 载入：' + af.toasts);
  else check('AlphaFold 载入（UniProt P00760，胰蛋白酶原）', af.res > 200 && af.bmax > 90, `${af.atoms} 原子 / ${af.res} 残基，B 因子列最高 ${af.bmax.toFixed(1)}（pLDDT）`);
} catch (e) { console.log('SKIP  AlphaFold 载入（网络不可用或超时）：' + e.message); }

/* ---------- 10. 窄屏 ---------- */
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
await settle(500);
const nar = await ev(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
check('390 px 窄屏无横向溢出', nar.sw <= nar.iw, `scrollWidth ${nar.sw} / innerWidth ${nar.iw}`);
await shot('v11-narrow');
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await settle(300);

/* ---------- 11. 其它格式（src/data/test 下的真实样本） ---------- */
const dataDir = dirname(pdb2Path), tdir = resolve(dataDir, 'test');
const rd = f => readFileSync(resolve(tdir, f), 'utf8');
const elc = o => { const m = {}; for (const a of o.atoms) m[a.el] = (m[a.el] || 0) + 1; return Object.keys(m).sort().map(k => k + ':' + m[k]).join(' '); };
const elcBuilt = await ev(() => { const o = window.__mv.scene.objs[0], m = {}; for (const a of o.atoms) m[a.el] = (m[a.el] || 0) + 1; return Object.keys(m).sort().map(k => k + ':' + m[k]).join(' '); });

const cif = await ev((t) => {
  const mv = window.__mv, r = mv.api.loadText(t, '3PTB.txt', false), o = r.o, ss = { H: 0, E: 0, C: 0 };
  for (const x of o.residues) if (x.kind === 0) ss[x.ss]++;
  const a = o.atoms[0];
  return { format: r.format, count: r.count, atoms: o.atoms.length, res: o.residues.length, ss, comps: o.comps.map(c => c.name + ':' + c.atoms.length), id: o.info.id, reso: o.info.resolution, org: o.info.organism, first: [a.name, a.resName, a.resSeq, +a.x.toFixed(3), +a.y.toFixed(3), +a.z.toFixed(3)] };
}, rd('3PTB.cif'));
check('mmCIF：3PTB.cif 与内置 PDB 一致（按内容识别，无扩展名）', cif.format === 'cif' && cif.count === 1 && cif.atoms === 1701 && cif.res === 287 && cif.ss.H === 29 && cif.ss.E === 71 && cif.comps.join() === '链 A:1629,CA A:1,BEN A1:9,水 A:62' && cif.id === '3PTB' && cif.reso === '1.7' && /Bos taurus/.test(cif.org) && cif.first.join() === 'N,ILE,16,-8.096,9.599,20.309', JSON.stringify(cif));

const afc = await ev((t) => { const r = window.__mv.api.loadText(t, 'AF-P00760.cif', false), o = r.o; return { format: r.format, atoms: o.atoms.length, res: o.residues.length, ca: o.residues.filter(x => x.ca >= 0).length, bmax: +o.bmax.toFixed(1), title: o.info.title.slice(0, 30) }; }, rd('AF-P00760-F1-model_v6.cif'));
check('mmCIF：AlphaFold 预测结构', afc.format === 'cif' && afc.atoms === 1804 && afc.res === 246 && afc.ca === 246 && afc.bmax > 90, JSON.stringify(afc));

const pq = await ev((t, elcSrc) => {
  const r = window.__mv.api.loadText(t, '3PTB_receptor.pdbqt', false), o = r.o, m = {};
  for (const a of o.atoms) m[a.el] = (m[a.el] || 0) + 1;
  return { format: r.format, count: r.count, atoms: o.atoms.length, el: Object.keys(m).sort().map(k => k + ':' + m[k]).join(' '), elcSrc };
}, readFileSync(resolve(dataDir, '3PTB.pdb'), 'utf8').split(/\r?\n/).map(l => /^(ATOM  |HETATM)/.test(l) ? l.slice(0, 77).padEnd(77, ' ') + (l.slice(76, 78).trim().toUpperCase() || 'C').padStart(2, ' ') : l).join('\n'), elcBuilt);
check('PDBQT：受体（3PTB 加原子类型列，元素与 PDB 一致）', pq.format === 'pdbqt' && pq.count === 1 && pq.atoms === 1701 && pq.el === pq.elcSrc, `${pq.atoms} 原子 · ${pq.el}`);

const lig = await ev((t) => {
  const r = window.__mv.api.loadText(t, '1iep_ligand.pdbqt', false), o = r.o, m = {};
  for (const a of o.atoms) m[a.el] = (m[a.el] || 0) + 1;
  return { format: r.format, count: r.count, atoms: o.atoms.length, bonds: o.bonds.length, el: m, resName: o.atoms[0].resName, kind: o.atoms[0].kind };
}, rd('1iep_ligand.pdbqt'));
check('PDBQT：AutoDock Vina 配体（原子类型 OA / HD / NA / A → 元素）', lig.format === 'pdbqt' && lig.count === 1 && lig.atoms === 40 && lig.bonds >= 40 && lig.bonds <= 46 && lig.el.N === 7 && lig.el.C === 29 && lig.el.O === 1 && lig.el.H === 3 && lig.resName === 'UNL' && lig.kind === 1, JSON.stringify(lig));

const vina = await ev((t) => {
  const mv = window.__mv, r = mv.api.loadText(t, 'poses', false);
  return { format: r.format, count: r.count, total: r.total, names: mv.scene.objs.slice(-r.count).map(o => o.name), atoms: r.o.atoms.length };
}, rd('1iep_ligand_vina_out.pdbqt'));
check('PDBQT：Vina 输出按构象拆成多个对象（按内容识别）', vina.format === 'pdbqt' && vina.count >= 2 && vina.count === vina.total && vina.atoms === 40 && vina.names[0] === 'poses' && vina.names[1] === 'poses_2', `${vina.count} 个构象：${vina.names.slice(0, 3).join(', ')} …`);

const sdf = await ev((t) => {
  const r = window.__mv.api.loadText(t, 'BEN_ideal.sdf', false), o = r.o, m = {};
  for (const a of o.atoms) m[a.el] = (m[a.el] || 0) + 1;
  return { format: r.format, count: r.count, atoms: o.atoms.length, bonds: o.bonds.length, el: m, resName: o.atoms[0].resName, explicit: o.bonds.length === 17 && o.bonds.every(b => b.length === 3) };
}, rd('BEN_ideal.sdf'));
check('SDF：苯甲脒（使用文件里的化学键）', sdf.format === 'sdf' && sdf.atoms === 17 && sdf.bonds === 17 && sdf.explicit && sdf.el.C === 7 && sdf.el.N === 2 && sdf.el.H === 8 && sdf.resName === 'BEN', JSON.stringify(sdf));

const mol2 = await ev((t) => { const r = window.__mv.api.loadText(t, 'BACE_1_ligand.mol2', false), o = r.o; return { format: r.format, count: r.count, atoms: o.atoms.length, bonds: o.bonds.length, resName: o.atoms[0].resName, resSeq: o.atoms[0].resSeq }; }, rd('BACE_1_ligand.mol2'));
check('MOL2：BACE-1 配体', mol2.format === 'mol2' && mol2.atoms === 87 && mol2.bonds === 88 && mol2.resName === 'E4Y401' && mol2.resSeq === 401, JSON.stringify(mol2));

const mae = await ev((t) => {
  const mv = window.__mv, r = mv.api.loadText(t, 'maeparser_test.mae', false), objs = mv.scene.objs.slice(-r.count);
  return { format: r.format, count: r.count, sizes: objs.map(o => o.atoms.length), bonds: objs.map(o => o.bonds.length), res: objs.map(o => o.atoms[0].resName), el: objs.map(o => o.atoms.map(a => a.el).sort().join('')), title: r.o.info.title };
}, rd('maeparser_test.mae'));
check('MAE：maeparser 测试文件（三个分子，重复列出的键去重）', mae.format === 'mae' && mae.count === 3 && mae.sizes.join() === '5,9,7' && mae.bonds.join() === '4,8,6' && mae.res.join() === 'UNK,UNK,UNK' && mae.el.join() === 'CHHOO,CHHNNOOOO,CHHHNOO', JSON.stringify(mae));

const nci = await ev((t) => {
  const mv = window.__mv, r = mv.api.loadText(t, 'NCI_aids_few.mae', false), objs = mv.scene.objs.slice(-r.count);
  return { format: r.format, count: r.count, total: r.total, first: objs[0].atoms.length, kinds: objs.map(o => o.atoms[0].kind) };
}, rd('NCI_aids_few.mae'));
check('MAE：多分子文件', nci.format === 'mae' && nci.count === nci.total && nci.count >= 3 && nci.first === 19 && nci.kinds.every(k => k === 1), `${nci.count} 个分子，首个 ${nci.first} 原子`);

const gz = await ev(async (b64) => {
  const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const mv = window.__mv, n0 = mv.scene.objs.length;
  await mv.api.readFiles([new File([u8], '3PTB.pdb.gz')]);
  const o = mv.scene.objs[mv.scene.objs.length - 1];
  return { added: mv.scene.objs.length - n0, name: o.name, atoms: o.atoms.length };
}, gzipSync(readFileSync(resolve(dataDir, '3PTB.pdb'))).toString('base64'));
check('gzip：直接拖入 .pdb.gz', gz.added === 1 && /^3PTB( \(\d+\))?$/.test(gz.name) && gz.atoms === 1701, JSON.stringify(gz));

const v3000 = await ev(() => {
  const t = ['benzene', '', '', '  0  0  0  0  0  0  0  0  0  0999 V3000', 'M  V30 BEGIN CTAB', 'M  V30 COUNTS 6 6 0 0 0', 'M  V30 BEGIN ATOM', 'M  V30 1 C 0.0 1.39 0.0 0', 'M  V30 2 C 1.2 0.69 0.0 0', 'M  V30 3 C 1.2 -0.69 0.0 0', 'M  V30 4 C 0.0 -1.39 0.0 0', 'M  V30 5 C -1.2 -0.69 0.0 0', 'M  V30 6 C -1.2 0.69 0.0 0', 'M  V30 END ATOM', 'M  V30 BEGIN BOND', 'M  V30 1 2 1 2', 'M  V30 2 1 2 3', 'M  V30 3 2 3 4', 'M  V30 4 1 4 5', 'M  V30 5 2 5 6', 'M  V30 6 1 6 1', 'M  V30 END BOND', 'M  V30 END CTAB', 'M  END', '$$$$'].join('\n');
  const r = window.__mv.api.loadText(t, 'benzene.sdf', false), o = r.o;
  return { format: r.format, atoms: o.atoms.length, bonds: o.bonds.length, el: o.atoms[0].el, resName: o.atoms[0].resName };
});
check('SDF：V3000 记录（苯环）', v3000.format === 'sdf' && v3000.atoms === 6 && v3000.bonds === 6 && v3000.el === 'C', JSON.stringify(v3000));
await shot('v12-formats');
await ev(() => { const mv = window.__mv; for (const o of mv.scene.objs.slice(1)) mv.api.removeObject(o); mv.api.selApply('none', false); mv.api.syncAllUI(); });

/* ---------- 12. 收尾 ---------- */
const end = await ev(() => ({ jserror: document.documentElement.dataset.jserror || '', stats: window.__mv.stats }));
check('全程无 JS 报错', !end.jserror && !logs.some(l => l.startsWith('[pageerror]') || l.startsWith('[error]')), end.jserror || logs.filter(l => /error/.test(l)).join(' ; '));
if (logs.length) console.log('--- console ---\n' + logs.join('\n'));
const fail = R.filter(r => !r.ok);
writeFileSync(resolve(out, 'verify.json'), JSON.stringify({ pass: R.length - fail.length, fail: fail.length, results: R, logs }, null, 1));
console.log(`\n${R.length - fail.length}/${R.length} 通过` + (fail.length ? '，失败：' + fail.map(f => f.name).join('；') : ''));
await browser.close();
process.exit(fail.length ? 1 : 0);
