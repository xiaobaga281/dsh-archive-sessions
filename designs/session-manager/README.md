# 会话管理界面 · 设计说明

最终采用的是 **DSH 默认风格**（插件 1.2.12 已同步）：普通设置弹窗、原生表格、紧凑中性复选框、SVG 排序箭头，以及按内容高度收起的空状态。

- [`default-dsh.html`](default-dsh.html)：可交互的 HTML 预览（示例数据，不连接 DSH）
- `default-dsh.png` / `default-dsh-empty.png` / `default-dsh-selected.png`：有数据、空状态、选中状态截图
- 地址后加 `?empty` 或 `?selected` 可切换预览状态

## 设计原则

1. **只用 DSH 既有主题 token**：颜色全部取自 `--dsw-alias-*`，不引入独立配色，主题切换时自动跟随。
2. **沿用设置弹窗的层级**：表头与选中行比内容底一档（`bg-layer-3`），表格本体与弹窗同层（`bg-layer-2`），避免表头与容器融成一块。
3. **控件尽量轻**：16px 中性复选框（选中、半选、禁用、聚焦）、12px 线性箭头随排序方向翻转，不使用字符箭头。
4. **文案只留必要信息**：页面说明为“搜索已归档的会话，恢复或永久删除。”，搜索框提示为“搜索已归档会话…”。
5. **安全动作与危险动作区分**：恢复是普通按钮，永久删除使用错误色并在执行前二次确认。
6. **只用真实数据**：标题、工作目录、会话 ID、创建时间、更新时间、大小、`live`、`pinned`、`archived`、`pendingDelete`，没有虚构字段或标签。

## 文件

- `default-dsh.html`：HTML + CSS 手工排版，由本机 Edge 无头渲染，不依赖远程字体或在线图片。
- `default-dsh.png`、`default-dsh-empty.png`、`default-dsh-selected.png`：对应预览截图（1440×960）。
