# 液态玻璃外观

本分支将顶栏、Dock、独立搜索框、首页切换控件、设置面板、对话框、按需弹出的菜单浮层及关键交互控件升级为高通透、强折射的 **Liquid Glass v2** 玻璃表面。控件边缘会弯曲背后的文字、图片和线条，并带轻微 RGB 色散与随指针旋转的高光描边；前景文字与按钮保持清晰渲染并辅以轻量 `--bew-glass-text-shadow`。

顶栏保留一层通栏底边折射玻璃（`edges="bottom" interactive`），取消外层胶囊、厚阴影与内嵌搜索框的独立滤镜；内嵌搜索输入采用单层凹槽填充，页面切换使用文字和下划线，避免无意义的滤镜堆叠。顶栏未登录态 `.login` 胶囊、Dock 旁的悬浮刷新／回到顶部圆形按钮、`Dialog` 与 `Settings` 关闭按钮均挂载实时 `<LiquidGlass variant="control" interactive>`（`.bew-glass-control--refracting`）。

顶栏全部按需弹出的浮层（`UploadPop`、`NotificationsPop`、`MorePop`、`UserPanelPop`、`OldUserPanelPop`、`ChannelsPop`、`FavoritesPop`、`HistoryPop`、`MomentsPop`、`WatchLaterPop`）、搜索历史／建议下拉面板、视频卡片右键菜单与设置侧栏均挂载 `<LiquidGlass variant="popover">`（`.bew-glass-surface.bew-refracting-popup`），仅在打开时折射，闲置开销接近零；内部滚动内容独立置于 `position: relative; z-index: 1` 子容器，使底层 `.popup-material` 始终锚定浮层边框。`Button`（通透／半透着色态）、`Input`、`Select`（触发器与下拉）、`Radio`（可拖拽放大水滴开关）与 `Slider`（放大胶囊滑块）等交互控件配合真实 `<LiquidGlass>` 材质层协同工作；设置分组使用无额外模糊的 `.bew-glass-surface--subtle`。视频封面和文字直接排布，不添加外层卡片底板，长信息流卡片（`VideoCard` / `BangumiCard`）不逐项创建折射滤镜。

材质分层兼顾晶莹通透度、轮廓立体感与复杂背景上的可读性：折射表面通过 `<LiquidGlass>` 的 6 组语义 `variant`（`chrome`、`control`、`lens`、`search`、`popover`、`modal`）统一控制折射剖面、模糊、色散、饱和度、亮度增益与双主题着色，并支持 `active`（抬升光照层与高光）与 `clear`（`3%` 浅色 / `2%` 深色清透水滴着色）修饰 prop。Tier 2 磨砂面板 `.bew-glass-surface` 将半透填充与 `backdrop-filter`（`--bew-filter-glass-1: blur(3.5px) saturate(185%) brightness(1.05/1.04)`，`--bew-filter-glass-2: blur(5.5px) saturate(180%) brightness(1.04/1.03)`，填充浅色 `26%` 白 / 深色 `34%` 深蓝灰）移至 `::before`（`position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none`）并搭配零优先级 `isolation: isolate`，避免 Chromium 在父元素建立 Backdrop Root 扁平化或拦截子级 `<LiquidGlass>` 的 SVG 折射；在 `.bew-refracting-popup::before` 上自动禁用以避免重复叠加。视频封面角标与暗色提示使用 `.bew-glass-badge`（`rgb(18 18 22 / 56%)`、`blur(4px) saturate(155%)` 与 `1px` 对角白色细边）。“降低毛玻璃模糊强度”与“禁用毛玻璃效果”会逐级降级或回退为高对比度实色表面。

## 开源参考

- [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass) v3.2.11（[文档](https://liquidglass.onemorethink.dev/)）：参考平滑圆角距离场 `field(p)`、凸面高度曲线、`bezel` / `edge` / `radial` 折射剖面公式、成型斜边／对角镜面描边／暖色底部焦散光照参数、表面与双层阴影令牌，以及无空转阻尼弹簧常数（上游 `engine.ts` 同时致谢 MIT 项目 Glisse 与 Glass HQ `liquid-glass` 0.0.2）。本扩展**未采用**其 React 组件与 `dom-snapshot.ts` Canvas2D/WebGL2 背景抓拍，原因是 Bilibili 页面包含大量无 CORS 头的跨域 `hdslb.com` 封面／头像、自定义壁纸与 `<video>` 元素，Canvas2D 抓拍会因跨域污染被拦截而丢失真实背景，且长信息流滚动期间遍历 DOM 并重绘纹理会引入滚动滞后与样式缺漏；因此仍保留实时合成器折射（Chromium SVG 背景滤镜与 Firefox 双路径）。
- [shuding/liquid-glass](https://github.com/shuding/liquid-glass)：Canvas 生成位移贴图，通过 SVG `feDisplacementMap` 对背景像素位移。
- [rdev/liquid-glass-react](https://github.com/rdev/liquid-glass-react)：边缘折射、RGB 色散，以及独立于前景内容的玻璃层。
- [Meapri/liquid-glass-web](https://github.com/Meapri/liquid-glass-web)：Firefox 使用实时元素图像作为普通 SVG 滤镜的输入。
- [Amir-Abushanab/liquid-glass-js](https://github.com/Amir-Abushanab/liquid-glass-js)：参考 Firefox 实时背景管线，移植连续圆弧折射剖面和位移贴图蓝通道的边缘高光；完整模式使用三通道轻微色散。
- [Surdeddd/liquidglassjs](https://github.com/Surdeddd/liquidglassjs)：参考圆角距离场法线、中心中性区域和低模糊材质。没有引入其背景 DOM 克隆后端。
- [ybouane/liquidglass](https://github.com/ybouane/liquidglass)：研究了其 WebGL 折射、光照及页面内容捕获方案；本扩展没有采用它的页面截图与持续渲染循环。

采用的 MIT 参考实现及完整许可见 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)。未引入 React 或新的运行时依赖。

## 启用与兼容性

新安装默认开启玻璃效果。已有配置会保留；升级后如果没有看到透明效果，请在 **设置 → 常规 → 毛玻璃和性能** 中关闭 **禁用毛玻璃效果**。

| 环境 / 设置 | 表现 |
| --- | --- |
| 桌面 Chrome / Edge 等 Chromium 浏览器 | SVG 背景折射、轻微色散和高光 |
| 桌面 Firefox（默认） | 实时元素图像与 SVG 曲面折射 |
| Firefox 132+，开启“Firefox 优先滚动同步” | 原生背景滤镜，以分段边缘位移近似折射；由合成器随滚动更新 |
| Safari / iOS 浏览器 | 磨砂玻璃回退，**没有背景折射** |
| 禁用毛玻璃 / 系统减少透明度 | 实色表面，停止折射 |
| 降低毛玻璃模糊强度 | 折射幅度与模糊减半，饱和度增幅按 `0.65×` 衰减；Chromium 与 Firefox 曲面模式均切换为 `dispersion = 0` 单次无色散位移，Tier 2 磨砂同步减弱 |
| 系统减少动态效果 | 停止指针高光跟随，缩短界面过渡 |

系统减少透明度仅在浏览器提供对应媒体查询时生效。Firefox 当前仍将此查询列为[默认关闭的实验功能](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Experimental_features#prefers-reduced-transparency_media_feature)；可以随时使用扩展内的“禁用毛玻璃效果”切换到实色界面。

这是一种 Web 上的折射近似实现。CSS 的 `url()` 语法支持不代表浏览器能处理所有 SVG 背景滤镜，因此 Chromium 和 Firefox 使用不同的渲染路径。Firefox 默认优先曲面观感；在 **设置 → 常规 → 毛玻璃和性能** 中打开 **Firefox 优先滚动同步**，可切换为合成器处理的分段折射。两种模式均在滚动期间保留折射。无法取得有效背景时回退到磨砂。

浅色和深色模式分别调整玻璃着色。自定义壁纸、主题色、禁用阴影设置继续生效；未设置壁纸时显示主题色渐变。

## 变体预设与动效材质

`<LiquidGlass>` 默认从 `src/utils/liquidGlassOptics.ts` 中的 `GLASS_VARIANTS` 读取预设；调用方可省略数值 prop 直接继承，也可显式传入 `strength`、`frost`、`bendMode`、`bevel`、`dispersion`、`saturate` 覆盖。通栏 `TopBar` 传入 `edges="bottom"`，将物理圆角归零并仅沿底边生成折射与光照（Firefox 曲面与原生分段路径均支持该选项）。根节点刻意不设 `--bew-lens-tint`，默认解析对应变体的 `--bew-lens-tint-<variant>`。

| `variant` | 典型表面 | `bendMode` | `strength`（底边） | `frost`（底边） | `bevel` | `dispersion` | `saturate` | 浅色 / 深色着色 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `chrome` | 顶栏、Dock（默认） | `bezel` | `52`（`34`） | `0.25`（`0.9`） | `24` | `0.11`（三通道） | `1.88` | `rgb(255 255 255 / 14%)` / `rgb(16 20 28 / 18%)`（底边 `22%` / `28%`） |
| `control` | 可交互玻璃控件、登录胶囊、Dock 悬浮按钮、关闭按钮 | `edge` | `56`（`34`） | `0`（`0.8`） | `22` | `0.125`（三通道） | `1.92` | `rgb(255 255 255 / 12%)` / `rgb(18 22 32 / 16%)` |
| `lens` | 放大水滴／滑块胶囊透镜 | `edge` | `62`（`36`） | `0`（`0.6`） | `20` | `0.14`（三通道） | `2.0` | `rgb(255 255 255 / 16%)` / `rgb(255 255 255 / 10%)` |
| `search` | 独立搜索框 | `bezel` | `46`（`28`） | `0.7`（`0.8`） | `22` | `0.08`（三通道） | `1.95` | `rgb(255 255 255 / 20%)` / `rgb(16 20 28 / 24%)` |
| `popover` | 顶栏浮层、搜索下拉、右键菜单、设置侧栏 | `bezel` | `44`（`26`） | `2.0`（`1.6`） | `26` | `0.055`（三通道） | `1.84` | `rgb(255 255 255 / 26%)` / `rgb(14 18 26 / 34%)` |
| `modal` | 设置主面板、对话框 | `bezel` | `48`（`28`） | `3.2`（`2.2`） | `30` | `0.04`（三通道） | `1.76` | `rgb(255 255 255 / 34%)` / `rgb(14 17 24 / 42%)` |

- **三种折射剖面（`bendMode`）**：均使用平滑圆角距离场 `smoothedCornerField`（`fr = max(radius, band)` 与真实圆角平滑过渡）消除小圆角对角折痕，并围绕中性值 `128` 做对称舍入编码。`bezel` 采用饱满圆弧凸面 `(1 - sqrt((2 - x) * x))^0.72`（保持进入平坦中心的 C1 零斜率）；`edge` 采用幂次边缘衰减 `(1 - smoothstep(0, bevel, -d))^1.32`；`radial` 在 `0.72 × min(halfW, halfH)`（底边模式为 `0.72 × halfH`）内混合 `bezel` 圆弧与 `ratio^5` 径向尾项。
- **sRGB 滤镜、亮度增益与降模糊单通道路径**：SVG `<filter>` 显式指定 `color-interpolation-filters="sRGB"`，避免默认的 `linearRGB` 使通道值 `128` 偏离 `0.5` 中性点导致背景整体偏移。完整模式下 6 组预设均执行三通道 RGB 色散位移并 `screen` 混合，同时叠加轻微亮度增益（浅色 `1.06` / 深色 `1.04`，`active` 时 `1.1` / `1.09`）；开启 `reduced` 时任意表面切换为 `dispersion = 0` 单次无色散位移，强度与模糊减半，Tier 2 磨砂降至 `blur(1.5px) saturate(135%)` 且着色提高至 `48–54%`。Firefox 曲面路径将 `saturate()` 上限限制在 `1.35`。
- **烘焙双主题 3D 光照贴图与 `2×` 小尺寸超采样**：`createGlassShadingMap` 基于同一平滑距离场与凸面高度曲线（`t = u^(1/1.4)`、`h = sqrt(1 - (1 - t)^2)`，`DESIGN_HEIGHT = 120`）为浅色和深色主题分别烘焙 PNG 光照层（`.lens-shading`）；平坦中心区保持 literal alpha `0` 以维持晶莹清透，仅刻画紧致内暗部轮廓、冷青色顶部冠面弯月、暖色 `#ffebdb` 底部焦散、`(1 - nz)^5` Fresnel 反光与约 `1.35px` 对角镜面描边（`135°/315°`）。`computeMapDimensions` 对 `max(w, h) <= 120px`（`SUPERSAMPLE_MAX_SIDE = 120`）的小胶囊／圆形按钮启用 **`2×` 超采样**（仍受单边 `1536px` 与面积 `180_000` 像素约束）；短边 `min(w, h) > 64px` 按 `8px` 步进量化，短边 `<= 64px` 保持精确尺寸。位移贴图（`lensCache`）与光照贴图（`shadingCache`）各自维护 **96 项真 LRU 缓存**（`MAX_CACHE_ENTRIES = 96`，保留逐字节 Xray 安全复制）。
- **水滴弹簧、凝胶拖拽与旋转描边（`src/composables/useGlassSpring.ts`）**：`stepSpring` 采用解析式阻尼谐振子（`dt <= 1/30s`），收敛后立即取消 `rAF`，静止时返回 `{}` 保持零后台开销；开启 `prefers-reduced-motion: reduce` 时直接吸附目标值。内置 `GLASS_SPRINGS`：`press { omega: 16, zeta: 0.6 }`、`hoverX { omega: 17, zeta: 0.42 }`、`hoverY { omega: 12, zeta: 0.34 }`、`slide { omega: 14, zeta: 0.75 }`、`drag { omega: 38, zeta: 0.92 }`、`pullRelease { omega: 20, zeta: 0.44 }`、`light { omega: 18, zeta: 0.85 }`。
  - `useGlassMotion`：默认 `hoverScale = 1.045`、`pressScale = 1.08`、`maxGrowPx = 6`、各向异性悬停水滴晃动 `hoverWobble = 0.032`，以及渐近式凝胶 `PULL` 拖拽（`pull = true`、`pullResistance = 0.55`、`maxPullPx = 8`，`stretchMax = 0.14` 且 `minSide <= 52px` 时升至 `0.18`，按面积守恒 `(1 + kx) / sqrt(1 + ky)` 挤压拉伸；独立搜索框设为 `pull: false` 以保持文本拖选流畅）。同时阻尼输出 `--lens-light-x/y`、随指针偏转 `40%` 的旋转 Fresnel 描边角 `--lens-rim-angle`（`computeRimAngle`，`135° ± 42°`）、`--lens-hover` 与 `--lens-press`（`<LiquidGlass interactive>` 亦独立驱动上述变量）。
  - `useGlassPressLight`：配合 `<LiquidGlass interactive>` 渲染 `.lens-press-light` 径向白色光斑，`220ms` 渐亮 / `380ms` 渐隐，半径钳制在 `36–180px`，浅／深色峰值 `0.38` / `0.26`。
  - `useSlidingGlassLens`：默认移动拉伸上限 `maxStretchX = 0.14`、`maxStretchY = 0.24`（首页标签栏与布局切换采用 `0.16` / `0.24`），并支持 `followHover`、`itemSelector`、`hideWhenIdle` 驱动 `.bew-glass-hover-lens` 滑移弯曲高光胶囊（用于 `UploadPop`、`MorePop`、`ChannelsPop`、`VideoCardContextMenu`、搜索建议列表、`Dock` 导航项与 `Settings` 侧栏；容器须绑定于非滚动内层节点以避免高度钳制）。
  - CSS 过渡节奏令牌包含 `--bew-glass-ease: cubic-bezier(0.23, 1, 0.32, 1)`、`--bew-glass-spring-ease: cubic-bezier(0.22, 1.28, 0.36, 1)`、`--bew-glass-tempo-in: 250ms`、`--bew-glass-tempo-out: 200ms`。
- **控件与嵌套折射工具类（`src/styles/liquidGlass.scss`）**：将描边色标拆分为 `--bew-glass-rim-stops` / `--bew-glass-rim-subtle-stops`，使子元素能根据各自的 `--lens-rim-angle` 实时重算 `linear-gradient()`。`.bew-glass-surface` 将模糊底板置于 `::before` 以解除 Chromium 嵌套 Backdrop Root 阻断（`OldTopBar.vue` 的顶部 30px 悬停桥接仅作用于非 `.bew-glass-surface` 或 `.bew-refracting-popup` 浮层，避免覆盖 `::before` 磨砂层）。`.bew-glass-control--refracting` 用于包裹直属 `<LiquidGlass>` 的实折射按钮／胶囊；叠加 `.bew-glass-control--tinted` 与 `--bew-glass-tint-color` 后呈现 `60%` 浅色 / `64%` 深色半透宝石玻璃着色（禁用毛玻璃或 `prefers-reduced-transparency: reduce` 时回退实色）。`.bew-glass-hover-lens` 提供菜单与列表行间滑移的弯月高光胶囊（禁玻璃时自动隐藏并恢复背景 hover）。`.bew-glass-surface--subtle` 用于内嵌分组面板（无 `backdrop-filter`，浅色 `18%` 白 / 深色 `6%` 白）；`.bew-glass-scrim` 用于模态遮罩（浅色 `26%` / 深色 `34%` 黑）。

## 实现

- `src/components/LiquidGlass.vue`：装饰性的玻璃层、浏览器渲染路径选择（输出 `data-refraction`、`data-glass-variant`、`data-glass-mode`）、`sRGB` SVG 滤镜图、尺寸观察、ShadowRoot／`.bewly-wrapper`／`documentElement` 深浅色同步监听、边框遮罩式指针高光（静态点 `22%, 8%`，向指针偏移 `40%` 并量化至 `0.5%`）、可选按压径向光斑与资源清理。Firefox 可在 SVG 连续曲面与原生分段位移之间切换；切换时释放旧路径的背景引用和监听器。折射只处理背景层，前景不参与位移。
- `src/utils/liquidGlassOptics.ts`：`GLASS_VARIANTS` 变体表、分辨率上限与 `8px` 量化、圆角距离场 `roundRectSdf`、平滑圆角场 `smoothedCornerField`、凸面高度与 3D 法线 `bevelHeightAndNormal`、`bezel` / `edge` / `radial` 剖面求值以及对称通道编码 `encodeSymmetricChannel`。
- `src/composables/useGlassSpring.ts`：解析式无空转阻尼弹簧 `stepSpring` / `useGlassSpring`，以及悬停按压微动效 `useGlassMotion`、按压径向光斑 `useGlassPressLight` 与滑动标签透镜 `useSlidingGlassLens`。
- `src/utils/firefoxGlassFilter.ts`：按共享平滑距离场生成原生边缘位移分区（支持 `edges="bottom"`），限制滤镜图规模；仅在尺寸或启用状态改变时计算。
- `src/utils/glassLens.ts`：生成位移贴图（`createGlassLensMap`）与双主题 3D 斜边／描边／焦散光照贴图（`createGlassShadingMap`），以双 96 项真 LRU 缓存复用 PNG Data URL，并逐字节复制 `ImageData`。
- `src/utils/curvedGlassLens.ts`：Firefox 连续圆弧剖面（`arc^0.78` 衰减，传入 `bevel` 上限 `30`、默认上限 `18`），复用 `liquidGlassOptics.ts` 的平滑距离场单位法线确定折射方向；边缘压缩向内平滑衰减，蓝通道保存细窄的方向高光（支持 `edges="bottom"` 与自定义 `bevel`）。
- `src/utils/firefoxGlass.ts`：背景选择、Shadow DOM 图像注册、滚动位置和裁剪同步，以及引用计数与注销。
- `src/utils/glassMotion.ts`：所有玻璃表面共享的滚动监听与帧调度。
- `src/utils/glassGeometry.ts`：同一帧共享背景尺寸、样式与祖先裁剪测量，下一帧重新读取以适应布局变化。
- `src/utils/glassSceneRenderer.ts`：图层增删交给 Vue，位置变化直接更新对应样式，跳过未变化的属性。
- `src/styles/liquidGlass.scss`：浅色 / 深色着色令牌、双层阴影、Tier 2 磨砂面板、内嵌分组面板、通透／着色控件、滑动透镜轨道、缩略图胶囊、模态遮罩，以及性能与辅助显示回退。

SVG 位移贴图与光照贴图只在尺寸、变体、主题或启用状态改变时生成，并受单边 `1536px` / 面积 `180_000` 像素、`<= 120px` 的 `2×` 超采样、量化分桶与双 96 项真 LRU 缓存约束。SVG 曲面模式由 Firefox 绘制实时元素图像，脚本同步其位置；原生模式直接处理合成背景。

### 已移除的 Firefox WebGL 试验（历史记录）

[PR #2](https://github.com/nikkkoni/BewlyBewly/pull/2) 于 2026-10-03 合并，试验实现保存在提交 `ab0ca072aea628d20d50ba16f2d7b4d6546b68a1`。其共享上下文、边缘分块、背景纹理缓存及 NaughtyDOM 栅格化器不再随主线发布；历史源码及对应许可仍可从该提交查阅。

当时 Firefox 157 软件合成环境的两轮 4 秒滚动测试中，WebGL 的 rAF 间隔中位数约 49ms / 42ms，同页 SVG 约 7ms；背景重建 10 / 6 次，停止后计数稳定。这些数据是主线程回调间隔，不是显示帧率；不能外推为所有硬件加速环境的结果。该实现没有解决滚动延迟：边缘坐标仍依赖主线程，还增加了 DOM 栅格化、纹理上传及 Canvas 转换和合成开销。跨域 iframe、视频、部分 CSS 遮罩及动画也不能完整重建。因此主线删除试验路径，保留默认 SVG 和可选原生滚动同步，而不是继续维护默认关闭的第三种模式。

旧配置中的 `firefoxWebGL` 字段被忽略，不重置整个设置对象，不自动改变 `firefoxPreferScrollSync`。后者默认仍为 `false`；曾经开启原生同步的用户继续保留该偏好。重新引入 WebGL 前，应先在目标硬件上证明性能收益，并解决主线程捕获与呈现开销，而不是只恢复开关。

### Firefox 原生合成器路径（132+，可选）

Firefox 的 [APZ 异步滚动](https://firefox-source-docs.mozilla.org/performance/scroll-linked_effects.html) 可以先于主线程推进画面。提高脚本采样率仍不能保证背景副本与真实页面同步。因此可选的原生路径直接通过 `backdrop-filter` 处理浏览器合成的背景，滚动时不复制页面、不测量背景位置，也不修改玻璃 DOM 或样式。

[Firefox 132](https://www.firefox.com/en-US/firefox/132.0/releasenotes/) 开始加速 `feOffset`、`feMerge` 和 `feGaussianBlur` 等 SVG 原语。`feImage`、`feDisplacementMap` 仍不能用于这条原生路径；含不支持原语的背景滤镜会被忽略。实现将圆角边缘拆成有限的矩形区域，每个区域偏移真实背景，然后合并到轻微模糊的底图上。中心保持透明，边缘产生分段近似折射；视觉上与 Chromium 连续位移和色散存在差别。

直边最多分为 6 带，圆角最多使用 3×3 分区，总位移分区不超过 44 个。Firefox 会为裁剪和合并生成额外内部节点；过大的滤镜图会使整个背景滤镜消失。分组显式限制处理区域，避免不必要的中间图层范围。滚动期间始终保留折射，无需修改浏览器实验设置或增加扩展权限。

原生同步不等于恒定高帧率：绘制仍受显卡、分辨率、页面内容和同时可见的玻璃面积影响。本机无头 Firefox 使用软件 WebRender，完整滤镜的绘制成本仍较高；普通硬件加速窗口的帧率尚未测量。

### Firefox SVG 连续曲面路径（默认与回退）

Firefox 用 `document.mozSetImageElement()` 显式注册扩展 Shadow DOM 内的背景，然后将 `-moz-element()` 作为独立装饰层的背景图。普通 `filter: url(...)` 负责折射，前景文字和按钮不进入滤镜。

背景包括扩展壁纸与页面内容。遇到玻璃控件时拆分绘制区域，排除玻璃自身和其前景，防止循环引用。原生 Bilibili 页面使用扩展宿主之外的页面区域。尺寸变化、页面切换和控件过渡会更新坐标，保留滚动容器的裁剪；实时元素图像由 Firefox 自动更新。仅在页面结构改变后重新查找绘制区域。

曲面路径在滚动期间持续显示 SVG 折射层。每个 Shadow Root 共享一组滚动监听，将同一帧内的事件合并后直接同步背景坐标，避免再多等待一帧。`scrollend` 同步最后位置；没有滚动和其他布局变化时不持续运行绘制循环。

同一帧内多个表面共用背景尺寸、样式和裁剪结果；只测量需要裁剪的祖先边界，避免为每个表面重复遍历读取。坐标变化直接写入现有图层，不触发整层 Vue 更新；背景图、尺寸和裁剪未变化时不重复写入。首次挂载尚未完成时，保存最新坐标并在节点就绪时应用，防止快速滚动期间挂载过期位置。

监听覆盖扩展内部、嵌套容器与原生页面。背景仍在玻璃范围内时复用注册图像，完全离开后释放；只在页面结构变化后重新查找背景。完整模式使用三个轻微不同的位移幅度产生色散，降低强度后只保留单次位移。视频区域不绘制额外卡片底板。Firefox 的 [APZ 异步滚动](https://firefox-source-docs.mozilla.org/performance/scroll-linked_effects.html) 可能先于主线程更新，因此繁重页面上仍可能出现折射延迟；这次曲面移植改善观感，并未消除该机制的同步限制。

折射默认集中在最多 18px 的边缘区域（传入自定义 `bevel` 或由 `variant` 指定时上限为 30px），中心保持中性。宽顶栏使用单位法线并配合 `edges="bottom"`，避免长宽比例放大侧边形变。细窄高光来自同一曲面贴图与 `.lens-shading` 光照层，额外的指针跟随高光 `.lens-rim` 仅通过遮罩作用于外缘描边（`1.3px`，底边模式 `1.35px`），减少对内容区域的灰白覆盖。浅色和深色模式共用几何、分别着色与烘焙光照。

多个玻璃表面共享注册图像，禁用、卸载或组件缓存停用时释放引用和监听器。单个表面最多使用 24 个绘制区域。Firefox 扩展中的 Canvas 缓冲区采用逐数值复制，避免隔离环境对跨域 JavaScript 对象的访问错误，无需新增权限。

Firefox 这条路线重绘所选页面区域，而非读取浏览器完整合成结果；复杂原生页面的叠层、跨域 iframe 或第三方覆盖层可能与 Chromium 不完全一致。无法取得有效背景时保留磨砂回退。导航栏保持单层，文字面板使用适度填充以兼顾通透和可读性。

### 邻近色反射、拖拽液态融合与按压光学反馈

- **邻近边缘色反射（`MIRROR`，`src/utils/glassNeighbors.ts`）**：按 `ShadowRoot` / `Document` 使用 `WeakMap` 隔离注册表，最后一个节点卸载时完整移除监听、定时器、隐藏探针与浮层，**静止时不运行 `rAF` 或 `setInterval`**。色彩提取 `extractGlassChromaColor` 依次读取显式 `data-glass-neighbor-color`、`--bew-glass-tint-color`、`--b-button-color` 与 `backgroundColor`，遇到 `var(...)` 或现代色彩表达式时优先在**同一 ShadowRoot 内部**的缓存隐藏探针 `<span>` 解析主题变量（不污染 Light DOM）；自动过滤低透明（`alpha < 0.08`）与低彩度灰／白／黑表面（`chroma < 0.14`），仅允许带 `data-glass-neighbor-luminous="true"` 的亮白表面按 `0.28` 权重轻微参与。布局测量按 `400ms` 节流批量读取一次 `getBoundingClientRect()`（`resize` 与被动 `scroll` 监听仅在同根至少 2 个注册表面时挂载），拖拽期间则按单帧 `rAF` 合并刷新；为每个表面选取 `24–96px` 有效半径（默认 `80px`）内最强的前 2 个非祖先／非后代彩色邻居，写入 `--lens-mirror-{a,b}*` 并渲染遮罩边缘层 `.lens-mirror` 与柔和内壁漫反 `.lens-mirror-bleed`（深色模式使用 `screen` 混合）。`<LiquidGlass>` 对 `control` / `search` 变体默认开启 `neighbors`，禁玻璃、`.is-opaque` 与 `prefers-reduced-transparency: reduce` 下自动清除并隐藏。
- **拖拽液态融合桥接（`melt`）**：在活跃凝胶拖拽移动达到 `>= 2px` 且 `prefers-reduced-motion` / 禁用毛玻璃均未开启时，`useGlassMotion` 会在邻近 `42px` 内存在可融合控件时将拉动上限从默认 `8px` 临时放宽至 `14px`（`control` 默认开启 `canMelt`，`Input`、开关／滑块拇指、关闭按钮与顶栏 `.login` 设为关闭）。`computeMeltBridgeGeometry` 采用 **`14px` 吸附 / `20px` 断开**迟滞阈值防抖，按四段三次贝塞尔生成凹面沙漏弯月体与外缘高光曲线，懒挂载单个根级 `position: fixed` 的 `.bew-glass-melt-bridge`（仅按桥接 `bounds` 裁切 `backdrop-filter` 与 `clip-path: path(...)`，叠加暗色外轮廓、暖色 `#ffebdb` 焦散与镜面高光线），并对静止邻居通过 `bindGlassMotionSympathy` 施加最高 `3.6px` 的面积守恒磁吸微倾；越过 `20px` 或松手时立即移除桥接节点并向双方注入反向阻尼回弹速度脉冲。
- **按压亮度泛光与折射压平（`GLOW` + `×0.86`）**：`useGlassMotion` 新增独立平滑弹簧（`omega: 12, zeta: 0.9`）驱动 `--lens-glow`（静止 `0` → 悬停 `0.42` → 按压 `1.0`），对应 `.lens-glow` 顶部穹顶反光与底部 `#ffebdb` 暖焦散；未挂载 `useGlassMotion` 的 `<LiquidGlass interactive>` 表面在父节点无内联 `--lens-glow` 时自动本地补充该变量，不覆盖父级弹簧值。实际按压期间（`pointerdown` → `pointerup` / `pointercancel`，不含悬停或静止态），`<LiquidGlass>` 将 `feDisplacementMap` 的有效 `scale` 等比压平为 **`0.86×`**（保持三通道 RGB 色散对称且不重建 Canvas 位移贴图）。

### Firefox 滚动同步与渲染延迟优化

针对控件级 `<LiquidGlass>` 增多后 Firefox `-moz-element()` 重绘与主线程读／写交错导致的卡顿，管线补充了以下按需与分级措施（**仅作用于 Firefox 路径，Chromium 保留完整嵌套 SVG 实时折射**）：

- **严格两阶段 Read → Write 调度（`src/utils/glassMotion.ts`）**：共享帧调度器支持 `{ read(context), write(result, context) }` 任务，同一 `rAF` 中先执行全部表面的读取再统一写入，并携带 `{ reason: 'scroll' | 'scrollend' | 'layout', scrollChanged, layoutChanged }` 上下文；共享单个被动 `resize` 与捕获 `scroll` / `scrollend` 监听，无订阅时立即取消待决 `rAF`。
- **纯滚动增量几何快路径（`src/utils/glassGeometry.ts`）**：在视口不变且存在有效滚动偏移增量的纯 `scroll` 帧上，按 `-(ΔscrollX), -(ΔscrollY)` 算术平移缓存矩形并复用可见性／裁剪样式，跳过重复 `getBoundingClientRect()` / `getComputedStyle()`；遇到未缓存节点、`position: sticky`、跨滚动祖先绝对定位、新增滚动容器、零增量事件、`scrollend` 或布局失效时回退实时读取。
- **节流延迟 DOM 变更处理（`createDeferredMutationHandler`）**：忽略 `.bew-liquid-glass` 与 `.bew-glass-melt-bridge` 内部及门户增删引发的自触发变更；滚动期间将背景重发现节流为至多每 `180ms` 一次，滚动结束（`scrollend` / 空闲）时补刷一次并在断开时清理定时器。
- **视口裁剪与优先级实时槽位池（`src/utils/firefoxGlass.ts`）**：`acquireFirefoxLiveSlot` 为每个根维护单个共享 `IntersectionObserver`（`rootMargin: '48px 0px'`），在可见表面中按优先级（`chrome` 底边 `100`、`chrome` `95`、`modal` `90`、`popover` `85`、`search` `80`、`control` `70`、`lens` `60`，同级先到先得）最多分配 **`MAX_FIREFOX_LIVE_SURFACES = 8`** 个活跃 `-moz-element()` 槽位；离屏或超额表面释放引用并回退至带 `.lens-shading` / `.lens-rim` / `.lens-mirror` / `.lens-glow` 的磨砂玻璃，同时 `collectGlassSources` 跳过 `.bew-glass-melt-bridge`。
- **仅限 Firefox 的 `tier="micro"` 分级与嵌套门控**：`Button`、`Input`、`Select` 触发器、`Radio` / `Slider` 拇指、`Dialog` / `Settings` 关闭按钮及顶栏 `.login` 标记为 `tier="micro"`，在 Firefox 两条折射路径下直接走轻量化磨砂弯月材质（保留烘焙光照、旋转描边、邻近色反射与完整弹簧动效）；`tier="auto"` 在 Firefox 曲面模式下亦通过 `shouldUseFirefoxLiveRefraction` 跳过 `variant="lens"` 与已嵌套在折射浮层／模态容器内的子表面。
- **滚动期单通道无色散降级与轻量原生分段**：`subscribeGlassScrollActivity`（`scrollend` 搭配 `140ms` 空闲回退）驱动 Firefox 曲面模式在滚动中临时将三通道 RGB `feDisplacementMap` 降为单通道无色散位移（暴露诊断属性 `data-glass-firefox-scrolling="true"`），并仅在滚动中通过 `setScrollingHint` 为 `.lens-scene` 设置 `will-change: transform`（静止后恢复三通道并清空提示）；`.lens-scene-clip` 增加 `contain: layout paint style`，`glassSceneRenderer` 抑制 `< 0.25px` 子像素抖动写入。Firefox 132+ 原生路径传入静止 `strength` 给 `createFirefoxGlassFilter`，裁剪有效位移 `< 0.75px` 的微弱 `feOffset` 分区（保持对称性与 `<= 44` 上限，且按压 `0.86×` 不触发重建）。
- **APZ 同步边界说明**：上述优化可显著降低主线程测量与 WebRender 重绘压力，但由于 Firefox 的 [APZ 异步滚动](https://firefox-source-docs.mozilla.org/performance/scroll-linked_effects.html) 仍可能先于主线程推进合成帧，默认 `-moz-element()` 曲面路径在重负载下无法在架构上保证零相位差；如需严格随合成器同步，仍建议在 **设置 → 常规 → 毛玻璃和性能** 中开启 **Firefox 优先滚动同步**（Firefox 132+）。

## 验证

构建：`pnpm build`、`pnpm build-firefox`。类型检查：`pnpm typecheck --noEmit`。测试：`pnpm exec vitest run`。

组件与光学单元测试位于 `src/tests/`：除覆盖浏览器选路、双路径切换、缓存停用与卸载、降低强度、禁用效果、减少透明度及设置入口约束的 `liquidGlassModes.spec.ts` 外，还包括 `liquidGlassOptics.spec.ts`（变体预设、距离场与剖面数学、量化与对称编码）、`useGlassSpring.spec.ts`（无空转弹簧收敛与减少动态吸附）以及 `glassLens.spec.ts`（位移／光照贴图与 LRU 缓存）。这些测试使用模拟场景和 JSDOM，不替代真实浏览器的折射像素和滚动合成验证。Liquid Glass v2 上层界面与交互控件改动后的完整构建、全量单测、类型检查及实机视觉回归待各并发切片合流后统一验证。

以下为 PR #2 合并时的历史验证记录，并非本次清理后重新执行的结果。当时 10 个测试文件共 32 项测试通过，Firefox 与 Chromium 生产构建、类型检查和修改文件 ESLint 通过；其中两个 WebGL 专用测试文件共 5 项测试已随实现移除。完整 WebGL 浏览器验证见 PR #2。

镜头数学测试覆盖边缘位移、中心中性、对称性、宽胶囊比例、贴图内存上限和非法尺寸。浏览器验证使用实际扩展的 Shadow DOM：在同一控件后放置网格，仅切换位移强度，比较截图以确认边缘像素确实发生形变。

Firefox 157.0 已在实际扩展中检查浅色 / 深色、搜索、设置、对话框、页面切换、原生页面、500px / 768px / 1440px 窗口及性能开关。本机 Firefox 最小窗口宽度为 500px；Chromium 另验证了 390px。Safari 仍需在对应真实浏览器上验证。

原生路径的平滑滚动、连续及反向滚轮测试中，玻璃层的 DOM 与样式更新次数均为 0。测试临时浏览器启用 `remote.screenshot.use_readback`，按照 [Mozilla 文档](https://firefox-source-docs.mozilla.org/gfx/DebuggingWebRenderScreenshots.html) 读取真实合成结果；背景网格的位移开关对照确认顶栏、Dock 和两个切换控件均产生实际折射像素。该测试设置不会写入用户浏览器。

独立压力场景每 160ms 阻塞主线程约 90ms，同时连续正向及反向滚动。先用位移开关对照确认测试玻璃确实折射，再捕获 Profiler 的 55 张合成帧：原生玻璃中心与外部背景没有检出条纹错位，旧脚本采样路径有 54 帧检出错位。判定允许每帧最多 2 个采样点误差以排除 JPEG 边界噪声；原生路径本次全部采样点一致。这个结果验证该场景下的同步性，不代表所有设备的帧率或零延迟保证。

单元测试覆盖原生分区对称性、边界、位移幅度、滤镜图上限和版本选择。曲面贴图测试覆盖边缘向内连续衰减、中心中性、方向高光、对称性和内存上限。曲面路径覆盖每帧更新、事件合并、最终位置同步、嵌套滚动、共享监听、离开视口的图像释放与卸载清理。

曲面移植在 Firefox 157.0 的实际扩展中通过网格位移开关检查：顶栏、Dock、两个切换控件、设置内容、设置侧栏和对话框均产生真实折射像素。连续三轮切换两种模式后，原生模式没有残留背景图像层，曲面模式恢复三通道折射；禁用效果、降低强度、搜索、深色和窄窗口检查通过。

测量与渲染测试还覆盖跨表面共享读取、下一帧刷新布局、嵌套裁剪与可见性变化、只更新变化的样式、坐标更新跳过 Vue 发布、延迟挂载采用最新位置，以及旧节点清理。

## 本地安装

解压扩展包，在 Chrome 的 `chrome://extensions` 或 Edge 的 `edge://extensions` 打开开发者模式，选择“加载已解压的扩展程序”，选中包含 `manifest.json` 的文件夹，然后刷新 Bilibili。

Firefox 使用独立构建：`pnpm build-firefox`，输出在 `extension-firefox/`。本地未签名包解压后，打开 `about:debugging#/runtime/this-firefox` → **临时载入附加组件** → 选择 `manifest.json`。临时扩展在重启 Firefox 后需要重新载入；常规持久安装需要 Mozilla 签名。
