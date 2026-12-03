# Antigravity Doc Editor

一个极轻量、零外部依赖的本地 Markdown 协同编辑器（类飞书云文档交互），专为与本地 AI Agent（**Antigravity / Claude Code / Trae / Codex / Cursor**）低 token 成本打磨长篇报告设计。

## 核心特性

- **类飞书单栏所见即所得（WYSIWYG）**：直接在渲染后的标题、正文、列表、表格里点哪改哪，支持 `# ` / `## ` / `- ` / `> ` 快捷输入与 `0.6s` 自动保存，随时可切回 Markdown 源码。
- **划词悬浮工具栏与批注**：选中文字直接弹出 `B | I | code | H2 | H3 | • | 💬 批注`，批注保存在同目录 `<file>.comments.json`（不污染原 `.md`），正文黄色高亮并支持点击双向跳转。
- **轻量历史快照与行级 Diff**：自动保留初始版本及最近 14 个时间快照（`<file>.history.json`），支持红删绿增行级对比与一键恢复。
- **最省 Token 的协同闭环**：点击顶部 **「📋 复制变更给 AI」**，一键打包「精简 Diff（仅含改动行）+ 全部未解决批注」，贴回对话即可让 AI 精准响应并总结你的修改偏好，避免整篇反复重读。

---

## 安装与使用

### 方式一：Antigravity（AGY）侧边栏插件（推荐）

直接把下面命令贴给你的 AGY Agent，或在终端执行：

```bash
git clone https://github.com/reneenie/antigravity-doc-editor.git ~/.gemini/config/plugins/doc-editor
```

1. 在 Antigravity 的 **Customizations** 页面启用 **Doc Editor**；
2. 在对话中点击 `[Doc Editor](sidecar://doc-editor/md_collab/)` 即可在右侧边栏打开，自动加载当前会话的 `.md` 文档。

---

### 方式二：Claude Code / Trae / Codex / Cursor / 任意本地 Agent

零依赖、纯原生 Node 启动（需要 Node.js 18+）：

```bash
git clone https://github.com/reneenie/antigravity-doc-editor.git ~/antigravity-doc-editor

# 在你的报告目录（或指定单个 .md 文件）启动，自动打开浏览器
node ~/antigravity-doc-editor/standalone.mjs /path/to/your/report_dir
```

可选指定端口：`--port 3456`。编辑和批注完后点顶部 **「📋 复制变更给 AI」**，直接粘贴回 Claude Code 对话即可。
