// 自动化 UI 冒烟测试：复用真实 preload + renderer，mock 主进程 IPC。
// 运行：npx electron scripts/ui-test.js
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

let saved = null;
let hideCalls = 0;
const loaded = [
  {
    id: 't1',
    title: '既有任务',
    dueDate: '2026-12-30',
    completed: false,
    completedAt: null,
    subtasks: [],
    notes: '',
    createdAt: new Date().toISOString()
  }
];

ipcMain.handle('tasks:load', () => JSON.parse(JSON.stringify(loaded)));
ipcMain.handle('tasks:save', (e, tasks) => {
  saved = JSON.parse(JSON.stringify(tasks));
  return true;
});
ipcMain.on('window:hide', () => {
  hideCalls++;
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 380,
    height: 540,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  await win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // 等待 renderer 的 init() 完成（列表渲染出预置任务）
  let ready = false;
  for (let i = 0; i < 50; i++) {
    const n = await win.webContents.executeJavaScript(
      `document.querySelectorAll('#task-list .task').length`
    );
    if (n === 1) {
      ready = true;
      break;
    }
    await sleep(100);
  }
  if (!ready) {
    console.log('FAIL: renderer 初始化未完成（任务列表为空）');
    app.exit(1);
  }

  const results = [];
  const test = async (name, fn) => {
    try {
      await fn();
      results.push(`PASS: ${name}`);
    } catch (e) {
      results.push(`FAIL: ${name} -> ${e.message}`);
    }
  };

  await test('添加任务', async () => {
    await win.webContents.executeJavaScript(`
      document.getElementById('new-title').value = '测试任务A';
      document.getElementById('new-date').value = '2026-12-31';
      document.getElementById('btn-add').click();
    `);
    const count = await win.webContents.executeJavaScript(
      `document.querySelectorAll('#task-list .task').length`
    );
    if (count !== 2) throw new Error(`列表应有2条，实际 ${count}`);
    if (!saved || saved.length !== 2) throw new Error('保存未写入');
  });

  await test('勾选完成并移出主界面', async () => {
    await win.webContents.executeJavaScript(
      `document.querySelector('#task-list .task .circle').click()`
    );
    const count = await win.webContents.executeJavaScript(
      `document.querySelectorAll('#task-list .task').length`
    );
    if (count !== 1) throw new Error(`勾选后应剩1条，实际 ${count}`);
    const done = saved.find((t) => t.completed);
    if (!done || !done.completedAt) throw new Error('completed/completedAt 未写入');
  });

  await test('点击任务进入详情并可修改标题', async () => {
    await win.webContents.executeJavaScript(
      `document.querySelector('#task-list .task').click()`
    );
    const visible = await win.webContents.executeJavaScript(
      `!document.getElementById('view-detail').classList.contains('hidden')`
    );
    if (!visible) throw new Error('详情视图未显示');
    await win.webContents.executeJavaScript(`
      const t = document.getElementById('detail-title');
      t.value = '修改后的标题';
      t.dispatchEvent(new Event('input'));
    `);
    await sleep(500); // 等待输入防抖
    if (!saved.some((t) => t.title === '修改后的标题')) throw new Error('标题修改未保存');
  });

  await test('添加子任务并勾选', async () => {
    await win.webContents.executeJavaScript(`
      document.getElementById('sub-new').value = '子任务1';
      document.getElementById('btn-sub-add').click();
    `);
    const n = await win.webContents.executeJavaScript(
      `document.querySelectorAll('#subtask-list .subtask').length`
    );
    if (n !== 1) throw new Error(`子任务应有1条，实际 ${n}`);
    if (!saved.some((t) => t.subtasks && t.subtasks.length === 1)) throw new Error('子任务未持久化');
    await win.webContents.executeJavaScript(
      `document.querySelector('#subtask-list .subtask .circle').click()`
    );
    if (!saved.some((t) => t.subtasks && t.subtasks[0] && t.subtasks[0].done)) throw new Error('子任务勾选未持久化');
  });

  await test('返回列表', async () => {
    await win.webContents.executeJavaScript(`document.getElementById('btn-back').click()`);
    const visible = await win.webContents.executeJavaScript(
      `!document.getElementById('view-list').classList.contains('hidden')`
    );
    if (!visible) throw new Error('列表视图未显示');
  });

  await test('历史记录视图', async () => {
    await win.webContents.executeJavaScript(`document.getElementById('btn-history').click()`);
    const n = await win.webContents.executeJavaScript(
      `document.querySelectorAll('#history-list .history-item').length`
    );
    if (n !== 1) throw new Error(`历史应有1条，实际 ${n}`);
    await win.webContents.executeJavaScript(`document.getElementById('btn-history-back').click()`);
  });

  await test('最小化按钮触发隐藏', async () => {
    await win.webContents.executeJavaScript(`document.getElementById('btn-min').click()`);
    if (hideCalls !== 1) throw new Error('window:hide 未触发');
  });

  await test('右键菜单显示', async () => {
    const ok = await win.webContents.executeJavaScript(`
      document.querySelector('#task-list .task').dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 50 })
      );
      !document.getElementById('ctx-menu').classList.contains('hidden')
    `);
    if (!ok) throw new Error('右键菜单未显示');
  });

  console.log(results.join('\n'));
  app.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
});
