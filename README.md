# MolView

单文件、零依赖的 WebGL2 分子结构查看与分析工具。双击 `index.html` 就能用，断网也能看内置结构。

支持 PDB、mmCIF、PDBQT、SDF/MOL、MOL2、MAE，以及它们的 `.gz` 压缩版，格式按文件内容自动识别。

在线版：<https://ganpingzhu904-dev.github.io/molview/>

![MolView 预览](preview.png)

## 功能

- **形态**：卡通（β 折叠带箭头）、球棍、线、空间填充球、溶剂排斥表面（1.4 Å 探针，可调不透明度）。蛋白、配体、水、离子可以分别设置形态，选中的部分还能叠加显示成任意形态。
- **多对象**：把多个结构文件拖进窗口；按 PDB ID 从 RCSB 载入；按 UniProt 登录号从 AlphaFold DB 载入。配体、水、离子自动分组。对接结果文件（PDBQT、SDF、MOL2、MAE）里的每个分子或构象会各自成为一个对象，方便逐个开关比较。
- **格式**：
  - mmCIF（AlphaFold 和 RCSB 的 `.cif`）：原子、链、二级结构、标题、分辨率、物种。
  - PDBQT（AutoDock / Vina）：按 AutoDock 原子类型识别元素，多个 MODEL 拆成多个构象。
  - SDF/MOL（V2000 和 V3000）、MOL2、MAE：使用文件里给出的化学键。
- **选择**：点击选中（原子、残基、链、对象四种粒度，Shift 加选），或用 PyMOL 风格的语法，例如 `resi 57+102 and name CA`。支持 `resi`、`resn`、`chain`、`name`、`elem`、`object`、`ss`、`ligand`、`water`、`ion`、`polymer`、`hetatm`，用 `and` / `or` / `not` 和括号组合。
- **标色**：给选区标色、彩虹、去色、隐藏、显示，并可存成命名选择。
- **测量**：点原子量距离、角度、二面角；选区到配体的最近距离；配体 4 Å 内的接触残基（点一下跳过去）。
- **叠合**：序列比对 + Kabsch 最小二乘 + 迭代精修，给出对齐残基数、RMSD、序列一致性，可重置位置。
- **剖切与截图**：近、远裁切面，可冻结在空间里；截图会带上测量标注。
- **其它**：6 种着色方式（元素、二级结构、链、B 因子、残基类型、彩虹）、氢键、自动旋转、序列条联动、深浅主题、窄屏适配。

## 用法

1. 用较新的 Chrome / Edge / Firefox / Safari 打开 `index.html`（需要 WebGL2）。
2. 拖入结构文件（PDB、mmCIF、PDBQT、SDF/MOL、MOL2、MAE，或它们的 `.gz` 压缩版），或在顶部输入 PDB ID、UniProt 登录号。
3. 点左上角「示例：+2PTN」可以联网载入 2PTN，并与内置的 3PTB 叠合。

| 操作 | 作用 |
|---|---|
| 左键拖拽 | 旋转 |
| 右键或 Shift 拖拽 | 平移 |
| 滚轮 | 缩放 |
| 双击 | 适应全部 |
| 点击 / Shift + 点击 | 选中 / 加选 |
| `T` | 切换深浅主题 |
| `R` | 复位视角 |
| `F` | 聚焦选择 |
| 空格 | 自动旋转 |
| `H` | 氢键 |
| `Esc` | 清空选择 |
| `1`–`6` | 切换着色方式 |

页面地址后加 `?q=1` 可以关闭超采样，软件渲染或老机器上会流畅很多。

## 目录

| 路径 | 内容 |
|---|---|
| `index.html` | 成品，也是构建产物 |
| `preview.png` | 预览图 |
| `src/` | 源码，见 [src/README.md](src/README.md) |
| `src/data/` | 内置的 3PTB；2PTN 只给验证脚本用 |
| `src/data/test/` | 格式测试用的真实样本，出处和许可见 [SOURCES.md](src/data/test/SOURCES.md) |

## 构建与验证

需要 Node.js。改完 `src/` 里的源码后重新生成 `index.html`：

```bash
node src/build.mjs
```

功能验证用无头 Chrome 跑 52 项检查（含 11 项格式解析），需要 `puppeteer-core`：

```bash
npm i puppeteer-core --prefix src/tools
node src/tools/verify.mjs index.html verify-shots
```

Chrome 不在默认路径时，用环境变量 `CHROME_PATH` 指定。

## 限制

- 不支持 mmCIF 的二进制变体（BCIF、mmTF），也不支持其它格式（GRO、XYZ 等）。
- 卡通只认 Cα 链；核酸按球棍显示。
- 表面最多处理 1.6 万个原子，更大的结构不生成表面。
- 氢键按 N···O 小于 3.5 Å 判定。
- 叠合默认用每个对象的第一条蛋白链。
- 一个文件最多载入 50 个分子或构象，场景里的原子总数上限是 40 万。

## 数据与许可

内置的 3PTB 和验证用的 2PTN 来自 [RCSB PDB](https://www.rcsb.org/)，PDB 数据以 CC0 发布。格式测试样本的出处和许可见 [src/data/test/SOURCES.md](src/data/test/SOURCES.md)。代码以 [MIT 许可证](LICENSE) 发布。
