const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen
} = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let tray = null;
let isQuitting = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());

  function dataFile() {
    return path.join(app.getPath('userData'), 'tasks.json');
  }

  function loadTasks() {
    try {
      const raw = fs.readFileSync(dataFile(), 'utf8');
      const data = JSON.parse(raw);
      return Array.isArray(data.tasks) ? data.tasks : [];
    } catch {
      return [];
    }
  }

  function saveTasks(tasks) {
    try {
      fs.mkdirSync(app.getPath('userData'), { recursive: true });
      fs.writeFileSync(dataFile(), JSON.stringify({ tasks }, null, 2), 'utf8');
      return true;
    } catch (err) {
      console.error('保存任务失败:', err);
      return false;
    }
  }

  function createWindow() {
    const W = 380;
    const H = 540;
    const { workArea } = screen.getPrimaryDisplay();

    mainWindow = new BrowserWindow({
      width: W,
      height: H,
      x: workArea.x + workArea.width - W - 16,
      y: workArea.y + workArea.height - H - 16,
      frame: false,
      resizable: false,
      show: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

    // 关闭 = 隐藏到托盘；真正退出走托盘菜单
    mainWindow.on('close', (e) => {
      if (!isQuitting) {
        e.preventDefault();
        mainWindow.hide();
      }
    });

    // 点击窗口外区域 = 隐藏到托盘
    mainWindow.on('blur', () => {
      if (!isQuitting && mainWindow.isVisible()) mainWindow.hide();
    });
  }

  function showWindow() {
    if (!mainWindow) return;
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('window:shown');
  }

  function toggleWindow() {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      showWindow();
    }
  }

  function createTray() {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'));
    tray = new Tray(icon);
    tray.setToolTip('任务板 — Ctrl+Shift+T 呼出');
    tray.on('click', toggleWindow);

    const contextMenu = Menu.buildFromTemplate([
      { label: '显示 / 隐藏任务板', click: toggleWindow },
      { type: 'separator' },
      {
        label: '开机自启',
        type: 'checkbox',
        checked: app.getLoginItemSettings().openAtLogin,
        click: (item) => {
          app.setLoginItemSettings({ openAtLogin: item.checked });
        }
      },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);
    tray.setContextMenu(contextMenu);
  }

  function registerShortcut() {
    const ok = globalShortcut.register('CommandOrControl+Shift+T', toggleWindow);
    if (!ok) {
      console.error('全局快捷键注册失败（可能被其他程序占用）');
    }
  }

  // IPC：渲染进程只通过这些接口读写数据
  ipcMain.handle('tasks:load', () => loadTasks());
  ipcMain.handle('tasks:save', (event, tasks) => saveTasks(tasks));
  ipcMain.on('window:hide', () => {
    if (mainWindow) mainWindow.hide();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.ziggy.taskboard');
    Menu.setApplicationMenu(null);
    createWindow();
    createTray();
    registerShortcut();

    // 首次启动（尚无数据）自动显示一次，便于发现；之后常驻托盘
    if (!fs.existsSync(dataFile())) {
      mainWindow.once('ready-to-show', () => showWindow());
    }
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  // 常驻托盘：所有窗口关闭时不退出
  app.on('window-all-closed', () => {});
}
