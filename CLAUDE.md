# CLAUDE.md — 任务板（Task Board）

本文件面向在此仓库工作的 AI 助手与协作者。

## 项目简介
Windows 桌面任务板：常驻系统托盘，`Ctrl+Shift+T` 呼出右下角小窗口，快速增删任务、勾选完成、管理子任务与备注、查看历史。核心理念是「简洁」——主界面只显示任务名 + 预计完成日期，其余信息（子任务、备注）在点击任务后展示。

## 技术栈
- Electron（主进程 + 原生 HTML/CSS/JS 渲染进程，无前端框架，保持轻量）。
- 数据持久化：主进程用 `fs` 读写 JSON（`app.getPath('userData')/tasks.json`，实测解析为 `%APPDATA%\task-board\tasks.json`，开发版与打包版共用），通过 IPC 暴露给渲染进程。
- 打包：electron-builder（NSIS 安装包 + portable 免安装版）。
- 图标：`scripts/generate-icon.js` 用纯 Node（zlib + 手写 PNG/ICO 编码）生成，无第三方依赖。

## 目录结构
- `main.js`：主进程 —— 窗口、托盘、全局快捷键、开机自启、JSON 存储、IPC。
- `preload.js`：`contextBridge` 暴露安全 API（不直接暴露 Node / fs）。
- `renderer/index.html` / `styles.css` / `renderer.js`：三个视图（列表 / 详情 / 历史）。
- `scripts/generate-icon.js`：图标生成脚本，`npm run gen-icon`。
- `scripts/ui-test.js`：自动化 UI 冒烟测试（mock 主进程 IPC，模拟真实点击），`npx electron scripts/ui-test.js`。
- `assets/`：生成的 `tray.png`、`icon.png`、`icon.ico`。

## 数据模型（tasks.json）
```json
{ "tasks": [ { "id", "title", "dueDate": "YYYY-MM-DD", "completed", "completedAt",
  "subtasks": [{ "id", "title", "done" }], "notes", "createdAt" } ] }
```
- 勾选 = 完成：`completed=true` 且写入 `completedAt`，主界面不再显示，进入历史。
- 删除（主界面右键 / 历史右键「永久删除」）都直接从数组移除，无软删除/回收站。
- `dueDate` 为空表示未设截止；列表按日期升序、无日期排末尾；逾期标红。

## IPC 约定（preload 暴露的 `window.api`）
- `loadTasks()` → 返回任务数组
- `saveTasks(tasks)` → 整体持久化（渲染进程持有状态，每次变更后整数组写回）
- `hideWindow()` → 隐藏到托盘
- `onWindowShown(cb)` → 窗口每次被呼出时触发，渲染进程据此重置回列表视图

## 关键行为
- 窗口无边框（`frame:false`）、`skipTaskbar:true`、`alwaysOnTop:true`，右下角定位，固定尺寸。
- 关闭按钮被拦截为「隐藏」，真正退出只能通过托盘菜单「退出」（`isQuitting` 标志放行 close）。
- 窗口 `blur` 即隐藏（点击窗口外区域自动收起）。
- 全局快捷键 `CommandOrControl+Shift+T`（Windows 即 Ctrl+Shift+T）。
- 开机自启通过 `app.setLoginItemSettings({ openAtLogin })`，托盘菜单提供开关（默认开）。
- 单实例锁 `requestSingleInstanceLock()`，二次启动时唤起已有窗口。
- 首次启动（无 tasks.json）自动显示一次窗口便于发现，之后常驻托盘。
- 任务修改入口：点击任务进详情（标题/日期/子任务/备注均可改），右键菜单也有「修改任务」。

## 约定
- ⚠️ 渲染层**不要声明与 `window.api` 暴露键同名的顶层 `const`**（如 `const api = window.api`）：新版 Electron 会抛 `SyntaxError: Identifier 'api' has already been declared`，导致整个脚本失效。已改用 `apiBridge` 等别名。
- 新增文件后，`package.json` 的 `build.files` 需包含它，否则打包会遗漏。
- 渲染进程只能通过 `window.api` 访问能力，勿在渲染层引入 Node / `fs`。
- 图标变更后运行 `npm run gen-icon` 重新生成，再 `npm run dist` 打包。
- 修改渲染层交互后先跑 `npx electron scripts/ui-test.js` 再打包。
- 修改渲染层样式/交互在 `renderer/`；窗口/托盘/存储逻辑在 `main.js`。
- 国内网络打包/下载 Electron 时用镜像：`ELECTRON_MIRROR`、`ELECTRON_BUILDER_BINARIES_MIRROR`（npmmirror）。
