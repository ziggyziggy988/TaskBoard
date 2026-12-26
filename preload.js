const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadTasks: () => ipcRenderer.invoke('tasks:load'),
  saveTasks: (tasks) => ipcRenderer.invoke('tasks:save', tasks),
  hideWindow: () => ipcRenderer.send('window:hide'),
  onWindowShown: (callback) => ipcRenderer.on('window:shown', () => callback())
});
