# MolView 源码

`../index.html` 是构建产物：单文件、零依赖、双击即可打开。要改功能请改这里的源码，然后重新构建。

## 目录

| 路径 | 内容 |
|---|---|
| `template.html` | 页面骨架与样式；两个占位符 `/*__APP_JS__*/`、`__PDB_DATA__` |
| `js/00-core.js` | 工具函数、元素表、PDB/PDBQT 解析、飘带、表面、叠合数学 |
| `js/15-formats.js` | mmCIF、SDF/MOL、MOL2、MAE 解析，格式识别与统一入口 `parseAny` |
| `js/10-gl.js` | WebGL2 渲染器：球 / 棍 / 线 / 卡通 / 表面、颜色纹理、剖切面 |
| `js/20-scene.js` | 对象、组件、形态、颜色、重建、拾取 |
| `js/30-camera.js` | 相机、包围盒、剖切面、投影 |
| `js/40-select.js` | 选择粒度、选择语法、标色 / 彩虹 / 隐藏 |
| `js/50-measure.js` | 距离 / 角度 / 二面角、配体最近距离与接触残基 |
| `js/60-align.js` | 结构叠合 |
| `js/70-ui.js` | 界面接线、截图、鼠标键盘 |
| `js/90-main.js` | 初始化、主循环、调试钩子 `window.__mv` |
| `data/3PTB.pdb` | 内置结构（胰蛋白酶 + 苯甲脒） |
| `data/2PTN.pdb` | 只给验证脚本用 |
| `data/test/` | 格式测试用的真实样本，出处和许可见 `SOURCES.md` |
| `build.mjs` | 构建脚本 |
| `tools/verify.mjs` | 无头 Chrome 功能验证（52 项） |
| `tools/preview.mjs` | 生成 `../preview.png` |

`js/` 下的文件按文件名顺序拼成一个立即执行函数，所以每段只写声明，副作用都放在 `90-main.js`。

## 构建

```powershell
node build.mjs                 # 输出 ../index.html
node build.mjs --out D:\x.html # 输出到别处
```

## 验证

需要 Node.js、Chrome 和 `puppeteer-core`：

```powershell
npm i puppeteer-core --prefix tools
node tools/verify.mjs ../index.html D:\verify-shots
```

Chrome 不在默认路径时用环境变量 `CHROME_PATH` 指定。脚本会输出每一项的通过情况和截图，最后一行是 `52/52 通过`。

## 备注

- 页面地址后加 `?q=1`（或任意数字）可以降低超采样倍数，软件渲染或老机器上会流畅很多。
- `window.__mv` 暴露了场景、相机和常用操作，验证脚本靠它检查内部状态。
- 表面是 1.4 Å 探针的溶剂排斥表面（距离变换 + 形态学闭运算 + 模糊），超过 1.6 万个原子不生成。
- 卡通只认 Cα 链；核酸没有 Cα，按球棍显示。
