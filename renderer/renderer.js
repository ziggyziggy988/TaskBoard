const apiBridge = window.api;

let tasks = [];
let currentTaskId = null;
let ctxMenuEl = null;

const $ = (s) => document.querySelector(s);

const viewList = $('#view-list');
const viewDetail = $('#view-detail');
const viewHistory = $('#view-history');

function uid() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fmtDue(date) {
  if (!date) return '';
  return date.slice(0, 4) === String(new Date().getFullYear()) ? date.slice(5) : date;
}
function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function persist() {
  return apiBridge.saveTasks(tasks);
}
function currentTask() {
  return tasks.find((t) => t.id === currentTaskId);
}
function showView(name) {
  viewList.classList.toggle('hidden', name !== 'list');
  viewDetail.classList.toggle('hidden', name !== 'detail');
  viewHistory.classList.toggle('hidden', name !== 'history');
}

/* ---------- 主视图：任务列表 ---------- */
function renderList() {
  const list = $('#task-list');
  list.innerHTML = '';
  const active = tasks.filter((t) => !t.completed);
  active.sort((a, b) => {
    if (!a.dueDate && !b.dueDate) return 0;
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  });
  $('#empty').classList.toggle('hidden', active.length > 0);
  for (const t of active) list.appendChild(renderTaskItem(t));
}

function renderTaskItem(t) {
  const li = document.createElement('li');
  li.className = 'task';

  const circle = document.createElement('button');
  circle.className = 'circle';
  circle.title = '完成';
  circle.addEventListener('click', (e) => {
    e.stopPropagation();
    completeTask(t.id);
  });

  const body = document.createElement('div');
  body.className = 'task-body';
  const title = document.createElement('div');
  title.className = 'task-title';
  title.textContent = t.title;
  const date = document.createElement('div');
  const overdue = t.dueDate && t.dueDate < todayStr();
  date.className = 'task-date' + (overdue ? ' overdue' : '');
  date.textContent = fmtDue(t.dueDate);
  body.appendChild(title);
  body.appendChild(date);

  li.appendChild(circle);
  li.appendChild(body);
  li.addEventListener('click', () => openDetail(t.id));
  li.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showContextMenu(e.clientX, e.clientY, [
      { label: '修改任务', action: () => openDetail(t.id) },
      { label: '删除任务', danger: true, action: () => deleteTask(t.id) }
    ]);
  });
  return li;
}

async function completeTask(id) {
  const t = tasks.find((x) => x.id === id);
  if (!t) return;
  t.completed = true;
  t.completedAt = new Date().toISOString();
  await persist();
  renderList();
}

async function deleteTask(id) {
  tasks = tasks.filter((x) => x.id !== id);
  if (currentTaskId === id) currentTaskId = null;
  await persist();
  renderList();
  renderHistory();
}

function addTask() {
  const input = $('#new-title');
  const title = input.value.trim();
  if (!title) return;
  tasks.push({
    id: uid(),
    title,
    dueDate: $('#new-date').value || '',
    completed: false,
    completedAt: null,
    subtasks: [],
    notes: '',
    createdAt: new Date().toISOString()
  });
  input.value = '';
  $('#new-date').value = '';
  persist();
  renderList();
  input.focus();
}

/* ---------- 详情视图 ---------- */
function openDetail(id) {
  currentTaskId = id;
  const t = currentTask();
  if (!t) return;
  $('#detail-title').value = t.title;
  $('#detail-date').value = t.dueDate || '';
  $('#detail-notes').value = t.notes || '';
  renderSubtasks();
  showView('detail');
}

function renderSubtasks() {
  const t = currentTask();
  const ul = $('#subtask-list');
  ul.innerHTML = '';
  if (!t) return;
  for (const s of t.subtasks) {
    const li = document.createElement('li');
    li.className = 'subtask' + (s.done ? ' done' : '');

    const circle = document.createElement('button');
    circle.className = 'circle small';
    circle.addEventListener('click', () => {
      s.done = !s.done;
      persist();
      renderSubtasks();
    });

    const title = document.createElement('span');
    title.className = 'subtask-title';
    title.textContent = s.title;

    const del = document.createElement('button');
    del.className = 'subtask-x';
    del.textContent = '×';
    del.title = '删除子任务';
    del.addEventListener('click', () => {
      t.subtasks = t.subtasks.filter((x) => x.id !== s.id);
      persist();
      renderSubtasks();
    });

    li.appendChild(circle);
    li.appendChild(title);
    li.appendChild(del);
    ul.appendChild(li);
  }
}

function addSubtask() {
  const t = currentTask();
  const input = $('#sub-new');
  const title = input.value.trim();
  if (!t || !title) return;
  t.subtasks.push({ id: uid(), title, done: false });
  input.value = '';
  persist();
  renderSubtasks();
}

/* ---------- 历史视图 ---------- */
function renderHistory() {
  const ul = $('#history-list');
  ul.innerHTML = '';
  const done = tasks.filter((t) => t.completed);
  done.sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
  $('#history-empty').classList.toggle('hidden', done.length > 0);
  for (const t of done) {
    const li = document.createElement('li');
    li.className = 'history-item';

    const title = document.createElement('div');
    title.className = 'history-title';
    title.textContent = t.title;
    const time = document.createElement('div');
    time.className = 'history-time';
    time.textContent = '完成于 ' + fmtDateTime(t.completedAt);

    li.appendChild(title);
    li.appendChild(time);
    li.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showContextMenu(e.clientX, e.clientY, [
        { label: '永久删除', danger: true, action: () => deleteTask(t.id) }
      ]);
    });
    ul.appendChild(li);
  }
}

/* ---------- 右键菜单 ---------- */
function ensureCtxMenu() {
  if (ctxMenuEl) return ctxMenuEl;
  ctxMenuEl = document.createElement('div');
  ctxMenuEl.id = 'ctx-menu';
  ctxMenuEl.className = 'hidden';
  document.body.appendChild(ctxMenuEl);
  document.addEventListener('click', hideCtxMenu);
  window.addEventListener('blur', hideCtxMenu);
  return ctxMenuEl;
}

function showContextMenu(x, y, items) {
  const el = ensureCtxMenu();
  el.innerHTML = '';
  for (const it of items) {
    const btn = document.createElement('button');
    btn.textContent = it.label;
    if (it.danger) btn.className = 'danger';
    btn.addEventListener('click', () => {
      hideCtxMenu();
      it.action();
    });
    el.appendChild(btn);
  }
  el.classList.remove('hidden');
  const rect = el.getBoundingClientRect();
  let px = x;
  let py = y;
  if (px + rect.width > window.innerWidth) px = window.innerWidth - rect.width - 4;
  if (py + rect.height > window.innerHeight) py = window.innerHeight - rect.height - 4;
  el.style.left = px + 'px';
  el.style.top = py + 'px';
}

function hideCtxMenu() {
  if (ctxMenuEl) ctxMenuEl.classList.add('hidden');
}

/* ---------- 初始化 ---------- */
async function init() {
  tasks = await apiBridge.loadTasks();
  renderList();

  $('#btn-add').addEventListener('click', addTask);
  $('#new-title').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addTask();
  });
  $('#btn-history').addEventListener('click', () => {
    renderHistory();
    showView('history');
  });
  $('#btn-history-back').addEventListener('click', () => showView('list'));
  $('#btn-back').addEventListener('click', () => {
    currentTaskId = null;
    renderList();
    showView('list');
  });

  $('#btn-sub-add').addEventListener('click', addSubtask);
  $('#sub-new').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addSubtask();
  });

  $('#detail-title').addEventListener('input', debounce(() => {
    const t = currentTask();
    if (t) {
      t.title = $('#detail-title').value;
      persist();
    }
  }, 300));
  $('#detail-date').addEventListener('change', () => {
    const t = currentTask();
    if (t) {
      t.dueDate = $('#detail-date').value;
      persist();
    }
  });
  $('#detail-notes').addEventListener('input', debounce(() => {
    const t = currentTask();
    if (t) {
      t.notes = $('#detail-notes').value;
      persist();
    }
  }, 300));

  $('#btn-min').addEventListener('click', () => apiBridge.hideWindow());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') apiBridge.hideWindow();
  });

  // 每次被快捷键/托盘呼出时，重置回列表视图
  apiBridge.onWindowShown(() => {
    currentTaskId = null;
    renderList();
    showView('list');
  });
}

init();
