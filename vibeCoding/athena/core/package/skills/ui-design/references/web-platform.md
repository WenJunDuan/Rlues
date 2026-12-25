# 网页平台写法

> 何时读：写 HTML、CSS 或前端脚本，要用弹窗、浮层、表格、表单、动画、懒加载、剪贴板、日期时间这类平台能力；或要把老写法换新。

网页平台变得快，凭记忆写容易写出过时的方案。动手前先查 Chrome 团队维护的 [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance)，不装技能，直接用命令行。

## 查

```sh
export DISABLE_TELEMETRY=1
npx -y modern-web-guidance@latest search "<2–5 个英文词>"
npx -y modern-web-guidance@latest retrieve "<id>[,<id>]"
```

- 一次查一个能力，写「动作加界面元素」，如 `light dismiss dialog`、`responsive data table`。不写框架名和业务词，两个能力分两次查。
- 用户没说元素名时先翻成元素：「删除前确认」查 `confirmation modal dialog`。
- 结果看 `description` 判断对不对。不对就换个词再查一次，仍没有就用 `list` 看一遍；确实没有，按平常做，不硬套。
- 对应的大类指南一起取，如 `forms`、`accessibility`、`performance`、`security`。输出存成文件时要读完。

连不上网时加 `--offline` 用缓存；还不行，写明「没查到指南」。

## 用

- 标着「广泛可用」的能力直接用。没到的必须带上指南给的退路，除非项目写明只支持新浏览器。
- 指南用原生写法举例。接到项目里时，组件用项目现成的，颜色、动效用项目令牌，平台能力本身不丢。
- 框架类型还不认识新属性时用类型转换带过去，不要因此删掉属性。
- `window` 之类在服务端渲染时要挡住；每个实例的 `id` 和锚点名各自生成。

写完对照指南过一遍，在回答里用一两句说明用了哪几份、避开了什么坑。没用上就不写。

## 把老写法换新

只在被要求整体更新或审查老写法时跑，平时改功能不跑：

```sh
npx -y modern-web-guidance@latest legacy-scan <目录> --json
```

它只覆盖约两成指南。每条按结果里的 `keepWhen`、`dropWhen` 核一遍，误报丢掉；留着的退路和第三方代码仍会被扫到，不必改到 0 条。
