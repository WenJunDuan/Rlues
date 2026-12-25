# 布局：三家原数与取舍

> 何时读：要引用出处、为特定平台做界面、或想改 SKILL.md 里的默认值。

读取日期 2026-12-26。Material 3 官网四页读不到（三页 404，一页无正文），下面的 Material 数字取自 Android 官方文档的对应页，那里写明断点与 Material 3 对应。

## 间距

| | Apple | Material（Android） | Fluent 2 |
|---|---|---|---|
| 基准 | 没给网格数 | 8 dp；图标、文字等小元素按 4 dp | 4 px |
| 档位 | — | 没列 | 0、2、4、6、8、10、12、16、20、24、28、32、36、40、48、52、56 |
| 元素之间 | 有边框的四周约 12 pt，无边框的按可见边缘约 24 pt | — | — |

Fluent 说清了间距为什么有用：隔得越远，看着越没关系；四周越空，看着越重要。所以分组先靠留白，不靠线。2、6、10 三档是给图标微调用的。

**我们的取舍**：用 4 px 档位，大块落在 8 的倍数上。两家都满足，数量也够少。

## 断点

| | 分级 |
|---|---|
| Material 宽度（dp） | 紧凑 <600；中等 600–839；展开 840–1199；大 1200–1599；特大 ≥1600 |
| Material 高度（dp） | 紧凑 <480；中等 480–899；展开 ≥900 |
| Fluent（px） | small 320–479；medium 480–639；large 640–1023；x-large 1024–1365；xx-large 1366–1919；xxx-large ≥1920 |
| Apple | 只分紧凑与常规两类，没有数字；按尺寸类决定布局，不按设备型号或方向 |

**我们的取舍**：Web 默认用 Material 的宽度四个断点，因为它和三种骨架配套，级数也少。多数界面只看宽度就够。横屏手机这类很矮的窗口再看高度。

## 骨架

| 骨架 | 紧凑 | 中等 | 展开 |
|---|---|---|---|
| 列表加详情 | 只显示一个，返回键回列表 | 同左 | 并排 |
| 主区加辅助区 | 辅助区在下方或底部面板 | 各一半 | 主区 70%，辅助区 30% |
| 信息流 | 单列 | 按最小宽度自动算列（示例 180 dp） | 同左 |

栅格常用 12 列，可分成二、三、四、六等份（Fluent）。栏间距取基准单位的倍数，可以随断点变。

导航随宽度换：窄屏用底部标签栏，变宽后可换成侧栏，功能不变（Apple）。

## 窗口变化

- Fluent 的五种手法：Reposition、Resize、Reflow、Show/hide、Re-architect。
- Apple：尺寸变了功能照旧，变化要认得出来；内容放在安全区内；字变大时，并排的改成上下叠，行高跟着长。
- Android 建议先把展开宽度做好，再决定中等宽度怎么办。
- 窗口特别大时内容保持水平居中（Apple 对 visionOS 的说法，Web 上同样好用）。

## 层级

- 按重要性排，最重要的放上方和起始侧（Apple）。
- 对齐方便扫读，缩进表达从属（Apple）。
- 内容多就分层展示：折叠、菜单、下一级页面（Apple）。
- macOS 上别把关键操作和信息放在窗口底边（Apple）。

## 点按区

| 平台 | 默认 | 最小 |
|---|---|---|
| iOS / iPadOS | 44×44 pt | 28×28 |
| macOS | 28×28 pt | 20×20 |
| visionOS | 60×60 pt | 28×28 |
| Web（Fluent） | 44×44 | — |
| Android（Fluent 页给的数） | 48×48 | — |

SKILL.md 里鼠标工具行的下限 24，取自 WCAG 2.2 的 2.5.8（AA）。

## 出处

- Apple：[Layout](https://developer.apple.com/design/human-interface-guidelines/layout)、[Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)、[Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)。网页要跑脚本才有正文，可读 `https://developer.apple.com/tutorials/data/design/human-interface-guidelines/<页>.json`。
- Material：[窗口分级](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes)、[网格与单位](https://developer.android.com/design/ui/mobile/guides/layout-and-content/grids-and-units)、[典型布局](https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts)；原站入口 [m3.material.io](https://m3.material.io/foundations/layout)。
- Fluent 2：[Layout](https://fluent2.microsoft.design/layout)。
