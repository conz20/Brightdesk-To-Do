// The separate Brightdesk To Do window: views with counts, tasks on a drawn garden, and a details pane.
(() => {
  'use strict';

  const frame = window.BrightdeskFrame;
  const { bar, make } = frame;
  const $ = id => document.getElementById(id);
  const service = () => window.BrightdeskTodoService;
  const ICONS = {
    'my-day': 'sun',
    important: 'star',
    planned: 'calendar',
    tasks: 'home',
    completed: 'check'
  };
  const REPEATS = [
    ['', 'Never'],
    ['daily', 'Every day'],
    ['weekdays', 'Weekdays'],
    ['weekly', 'Every week'],
    ['monthly', 'Every month'],
    ['yearly', 'Every year']
  ];
  const STYLES = `
@media screen {
html.bd-todo .todo-lists { display: flex; flex-direction: column; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--bd-rule); }
html.bd-todo .todo-new-list { color: var(--bd-accent2); }
html.bd-todo .todo-steps { display: flex; flex-direction: column; border: 1px solid var(--bd-rule); border-radius: 4px; background: var(--bd-field); }
html.bd-todo .todo-step { display: flex; align-items: center; gap: 9px; min-height: 38px; padding: 0 6px 0 11px; border-bottom: 1px solid var(--bd-rule); }
html.bd-todo .todo-step:last-child { border-bottom: 0; }
html.bd-todo .todo-details .todo-step input[type="text"] { flex: 1; min-width: 0; height: 34px; margin: 0; padding: 0 4px; background: none; border: 0; box-shadow: none; font-size: 13px; font-weight: 400; }
html.bd-todo .todo-step input[type="checkbox"] { flex: none; width: 16px; height: 16px; margin: 0; accent-color: var(--bd-accent2); }
html.bd-todo .todo-step.is-done input[type="text"] { color: var(--bd-quiet); text-decoration: line-through; }
html.bd-todo .todo-step button { display: grid; flex: none; place-items: center; width: 26px; height: 26px; min-height: 0; padding: 0; color: var(--bd-quiet); background: none; border: 0; border-radius: 4px; cursor: pointer; }
html.bd-todo .todo-step button:hover { background: var(--bd-hover); }
html.bd-todo .todo-step > svg { flex: none; color: var(--bd-accent2); stroke: var(--bd-accent2); }
html.bd-todo .todo-details .todo-while-closed { display: flex; align-items: center; gap: 8px; margin: -4px 0 0; font-size: 13px; }
html.bd-todo .todo-details .todo-while-closed input { flex: none; width: 16px; height: 16px; min-height: 0; margin: 0; accent-color: var(--bd-accent2); }
html.bd-todo .todo-step .todo-file { flex: 1; width: auto; min-width: 0; justify-content: start; overflow: hidden; color: var(--bd-ink2); font: inherit; font-size: 13px; text-align: left; text-overflow: ellipsis; white-space: nowrap; display: block; }
html.bd-todo.bd-window .bd-pane .todo-details .todo-add-file { position: relative; display: flex; margin: 0; font-size: 13px; cursor: pointer; }
html.bd-todo .todo-details .todo-add-file:hover { background: var(--bd-hover); }
html.bd-todo .todo-details .todo-add-file input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
html.bd-todo .todo-add-file:has(input:focus-visible) { outline: 2px solid var(--bd-accent2); }
html.bd-todo .todo-hint { margin: -6px 0 0; color: var(--bd-quiet); font-size: 12px; }
html.bd-todo .todo-reminder { position: fixed; inset: auto 18px 18px auto; box-sizing: border-box; width: 320px; margin: 0; padding: 14px 16px; color: var(--bd-ink2); background: var(--bd-field); border: 1px solid var(--bd-rule); border-left: 4px solid var(--bd-accent2); border-radius: 7px; box-shadow: 0 8px 28px rgba(0, 0, 0, .3); font-size: 13px; }
html.bd-todo .todo-reminder b { display: block; margin: 2px 0 12px; font-size: 15px; overflow-wrap: anywhere; }
html.bd-todo .todo-reminder button { height: 30px; min-height: 0; margin-right: 7px; padding: 0 12px; color: var(--bd-ink2); background: var(--bd-bar); border: 1px solid var(--bd-rule); border-radius: 4px; font: inherit; cursor: pointer; }
html.bd-todo .todo-narrow .bd-side { width: 56px; min-width: 56px; flex-basis: 56px; }
html.bd-todo .todo-narrow { grid-template-columns: 56px minmax(0, 1fr); }
html.bd-todo .todo-narrow.has-pane { grid-template-columns: 56px minmax(0, 1fr) auto; }
html.bd-todo .todo-narrow .bd-side :is(.todo-view-name, .todo-view-count, b, span:not(.todo-view-name)) { display: none; }
}`;
  let pane = null;
  let details = null;
  let chosen = null;
  let lists = null;

  const myLists = () => (Array.isArray(activeDoc().lists) ? activeDoc().lists : []);
  const openList = () => myLists().find(list => `list:${list.id}` === state.todoView) || null;
  const clock = value => new Date(value).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  const today = () => new Date().toLocaleDateString('en-CA');
  const taskNow = () => todoTasks().find(task => task.id === chosen) || null;
  const shown = view => service().filterTasks(todoTasks(), { view, query: '', today: today() });

  function change(patch) {
    if (!taskNow()) return;
    try {
      replaceTodoTask(chosen, patch);
    } catch (error) {
      frame.showMessage(error.message);
      fillDetails();
    }
  }

  // Some changes are worked out by the service from the whole task.
  function rework(action) {
    if (!taskNow()) return false;
    try {
      const next = action(taskNow());
      activeDoc().tasks = todoTasks().map(task => (task.id === chosen ? next : task));
      saveTodoTasks();
      renderTodoWorkspace();
      return true;
    } catch (error) {
      frame.showMessage(error.message);
      fillDetails();
      return false;
    }
  }

  function showView(view) {
    state.todoView = view;
    renderTodoWorkspace();
  }

  function keepLists(next) {
    activeDoc().lists = next;
    saveTodoTasks();
    renderTodoWorkspace();
  }

  async function askListName(title, value, action, use) {
    const name = await frame.ask(title, value, { action });
    if (name === null) return;
    try {
      use(name);
    } catch (error) {
      frame.showMessage(error.message);
    }
  }

  const newList = () =>
    askListName('Name of the new list', '', 'Create', name => {
      const next = service().addList(myLists(), name);
      state.todoView = `list:${next.at(-1).id}`;
      keepLists(next);
      $('todo-new-title').focus();
    });

  function openListMenu(button, list) {
    frame.menu(button, list.name, [
      {
        caption: 'Rename list…',
        pick: () => void askListName('List name', list.name, 'Rename', name => keepLists(service().renameList(myLists(), list.id, name)))
      },
      {
        caption: 'Delete list',
        pick: () => {
          if (!window.confirm(`Delete the list “${list.name}”? Its tasks stay in Tasks.`)) return;
          const after = service().deleteList(myLists(), todoTasks(), list.id);
          activeDoc().tasks = after.tasks;
          if (state.todoView === `list:${list.id}`) state.todoView = 'tasks';
          keepLists(after.lists);
        }
      }
    ]);
  }

  function showLists() {
    const add = make('button', { type: 'button', className: 'bd-side-item todo-new-list', title: 'New list (Ctrl+L)' }, [
      frame.icon('plus', 17),
      make('span', { className: 'todo-view-name', text: 'New list' })
    ]);
    add.addEventListener('click', () => void newList());
    lists.replaceChildren(
      ...myLists().map(list => {
        const view = `list:${list.id}`;
        const button = make('button', { type: 'button', className: 'bd-side-item todo-list-item', title: list.name }, [
          frame.icon('list', 17),
          make('span', { className: 'todo-view-name', text: list.name }),
          make('span', { className: 'todo-view-count', text: String(shown(view).length || '') })
        ]);
        button.classList.toggle('active', state.todoView === view);
        button.addEventListener('click', () => showView(view));
        button.addEventListener('contextmenu', event => {
          event.preventDefault();
          openListMenu(button, list);
        });
        return button;
      }),
      add
    );
  }

  function fillSteps(task) {
    const rows = (task.steps || []).map(step => {
      const check = make('input', { type: 'checkbox', checked: step.done });
      check.setAttribute('aria-label', `Done: ${step.text}`);
      check.addEventListener('change', () => rework(now => service().updateStep(now, step.id, { done: check.checked })));
      const words = make('input', { type: 'text', value: step.text, maxLength: 240 });
      words.setAttribute('aria-label', 'Step');
      words.addEventListener('change', () => rework(now => service().updateStep(now, step.id, { text: words.value })));
      const remove = make('button', { type: 'button', title: 'Delete step' }, [frame.icon('close', 13)]);
      remove.setAttribute('aria-label', `Delete step: ${step.text}`);
      remove.addEventListener('click', () => rework(now => service().removeStep(now, step.id)));
      return make('div', { className: `todo-step${step.done ? ' is-done' : ''}` }, [check, words, remove]);
    });
    details.steps.replaceChildren(...rows, details.addStep);
    details.newStep.placeholder = rows.length ? 'Next step' : 'Add step';
  }

  /* ---------- files ---------- */
  const MOST = 25 * 1024 * 1024;
  async function attach(box) {
    const id = chosen;
    const picked = [...box.files];
    box.value = '';
    const large = picked.find(file => file.size > MOST);
    if (large) return frame.showMessage(`${large.name} is larger than 25 MB`);
    try {
      const kept = await Promise.all(picked.map(window.BrightdeskTodoFiles.keep));
      activeDoc().tasks = todoTasks().map(task => (task.id === id ? service().addFiles(task, kept) : task));
      saveTodoTasks();
      renderTodoWorkspace();
    } catch (error) {
      frame.showMessage(error.message);
    }
    return undefined;
  }
  function fillFiles(task) {
    const rows = (task.files || []).map(file => {
      const open = make('button', { type: 'button', className: 'todo-file', title: `Save ${file.name}`, text: file.name });
      open.addEventListener('click', () => window.BrightdeskTodoFiles.save(file).catch(error => frame.showMessage(error.message)));
      const remove = make('button', { type: 'button', title: 'Take out' }, [frame.icon('close', 13)]);
      remove.setAttribute('aria-label', `Take out ${file.name}`);
      remove.addEventListener('click', () => rework(now => service().removeFile(now, file.id)));
      return make('div', { className: 'todo-step' }, [frame.icon('attach', 16), open, remove]);
    });
    details.files.replaceChildren(...rows, details.addFile);
  }

  /* ---------- reminders ---------- */
  // The desktop side keeps a short list of what is still to come, for when this window is closed.
  let sent = '';
  function sendReminders() {
    const items = todoTasks()
      .filter(task => task.remindAt && !task.reminded && !task.completed)
      .map(({ id, title, remindAt }) => ({ id, title, remindAt }));
    const text = JSON.stringify(items);
    if (text === sent) return;
    sent = text;
    window.brightdesk.keepReminders(items).catch(error => console.warn('The reminders could not be kept for later.', error));
  }
  async function beginReminders() {
    window.brightdesk.onOpenTask(id => showTask(id));
    try {
      const { on, shown: seen, task } = await window.brightdesk.startReminders();
      details.whileClosed.checked = on;
      const done = new Set(seen.map(({ id, remindAt }) => `${id} ${remindAt}`));
      const isDone = item => done.has(`${item.id} ${item.remindAt}`) && !item.reminded;
      if (todoTasks().some(isDone)) {
        activeDoc().tasks = todoTasks().map(item => (isDone(item) ? service().updateTask(item, { reminded: true }) : item));
        saveTodoTasks();
        renderTodoWorkspace();
      }
      if (task) showTask(task);
    } catch (error) {
      console.warn('Reminders for a closed window are not available.', error);
      details.whileClosed.disabled = true;
    }
    sendReminders();
    setInterval(remind, 15000);
    remind();
  }
  function showTask(id) {
    const task = todoTasks().find(item => item.id === id);
    if (!task) return;
    showView(task.completed ? 'completed' : 'tasks');
    openTask(id);
  }
  function remind() {
    const now = new Date();
    const stamp = `${today()}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const [task] = service().dueReminders(todoTasks(), stamp);
    if (!task || document.querySelector('.todo-reminder')) return;
    const box = make('div', { className: 'todo-reminder', popover: 'manual' });
    box.setAttribute('role', 'alert');
    const answer = patch => {
      box.remove();
      if (todoTasks().some(item => item.id === task.id)) replaceTodoTask(task.id, patch);
    };
    const button = (text, action) => {
      const part = make('button', { type: 'button', text });
      part.addEventListener('click', action);
      return part;
    };
    const later = () => {
      const time = new Date(Date.now() + 10 * 60000);
      const two = value => String(value).padStart(2, '0');
      return `${time.toLocaleDateString('en-CA')}T${two(time.getHours())}:${two(time.getMinutes())}`;
    };
    box.append(
      make('span', { text: 'Reminder' }),
      make('b', { text: task.title }),
      button('Open', () => {
        answer({ reminded: true });
        openTask(task.id);
      }),
      button('In 10 minutes', () => answer({ remindAt: later() })),
      button('Dismiss', () => answer({ reminded: true }))
    );
    document.body.append(box);
    box.showPopover();
  }

  /* ---------- keyboard ---------- */
  function useShortcut(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || document.querySelector('dialog[open]')) return;
    const task = taskNow() || todoTasks().find(item => item.id === document.activeElement?.closest('.todo-task-card')?.dataset.taskId);
    const actions = {
      n: () => $('todo-new-title').focus(),
      l: () => void newList(),
      f: () => $('todo-search').focus(),
      1: () => $('todo-wrap').classList.toggle('todo-narrow'),
      t: () => task && replaceTodoTask(task.id, { myDay: !task.myDay }),
      d: () => {
        if (!task) return;
        activeDoc().tasks = service().completeInList(todoTasks(), task.id, !task.completed);
        saveTodoTasks();
        renderTodoWorkspace();
      }
    };
    const action = actions[event.key.toLowerCase()];
    if (!action) return;
    event.preventDefault();
    action();
  }

  function makeDetails() {
    const title = make('input', { type: 'text', maxLength: 240 });
    title.setAttribute('aria-label', 'Task');
    title.addEventListener('change', () => (title.value.trim() ? change({ title: title.value }) : fillDetails()));
    const myDay = make('button', {
      type: 'button',
      className: 'todo-detail-button'
    });
    myDay.addEventListener('click', () => change({ myDay: !taskNow().myDay }));
    const important = make('button', {
      type: 'button',
      className: 'todo-detail-button'
    });
    important.addEventListener('click', () => change({ important: !taskNow().important }));
    const due = make('input', { type: 'date' });
    due.addEventListener('change', () => change({ dueDate: due.value }));
    const priority = make(
      'select',
      {},
      [
        ['low', 'Low'],
        ['normal', 'Normal'],
        ['high', 'High']
      ].map(([value, text]) => make('option', { value, text }))
    );
    priority.addEventListener('change', () => change({ priority: priority.value }));
    const notes = make('textarea', { rows: 6, placeholder: 'Add a note' });
    notes.setAttribute('aria-label', 'Note');
    notes.addEventListener('change', () => change({ notes: notes.value }));
    const remove = make('button', { type: 'button', className: 'todo-detail-button is-remove' }, [frame.icon('trash', 16), 'Delete task']);
    remove.addEventListener('click', () => {
      const task = taskNow();
      if (!task || !window.confirm(`Delete “${task.title}”?`)) return;
      activeDoc().tasks = service().deleteTask(todoTasks(), task.id);
      pane.hide();
      saveTodoTasks();
      renderTodoWorkspace();
    });
    const newStep = make('input', { type: 'text', maxLength: 240 });
    newStep.setAttribute('aria-label', 'New step');
    const keepStep = () => {
      if (!newStep.value.trim()) return;
      const text = newStep.value;
      newStep.value = '';
      rework(task => service().addStep(task, text));
    };
    newStep.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      keepStep();
      newStep.focus();
    });
    newStep.addEventListener('change', keepStep);
    const addStep = make('div', { className: 'todo-step' }, [frame.icon('plus', 16), newStep]);
    const steps = make('div', { className: 'todo-steps' }, [addStep]);
    const reminder = make('input', { type: 'datetime-local' });
    reminder.addEventListener('change', () => change({ remindAt: reminder.value }));
    const whileClosed = make('input', { type: 'checkbox' });
    whileClosed.addEventListener('change', async () => {
      try {
        whileClosed.checked = await window.brightdesk.turnReminders(whileClosed.checked);
        frame.showMessage(whileClosed.checked ? 'Reminders will come while To Do is closed' : 'Reminders will come only while To Do is open');
      } catch (error) {
        whileClosed.checked = !whileClosed.checked;
        frame.showMessage(`This could not be changed: ${error.message}`);
      }
    });
    const fileBox = make('input', { type: 'file', multiple: true });
    fileBox.setAttribute('aria-label', 'Add files');
    fileBox.addEventListener('change', () => void attach(fileBox));
    const addFile = make('label', { className: 'todo-step todo-add-file' }, [frame.icon('plus', 16), 'Add files', fileBox]);
    const files = make('div', { className: 'todo-steps' }, [addFile]);
    const repeat = make(
      'select',
      {},
      REPEATS.map(([value, text]) => make('option', { value, text }))
    );
    repeat.addEventListener('change', () => change({ repeat: repeat.value }));
    const list = make('select');
    list.addEventListener('change', () => change({ listId: list.value }));
    const box = make('div', { className: 'todo-details' }, [
      title,
      steps,
      myDay,
      important,
      make('label', {}, ['Remind me', reminder]),
      make('label', { className: 'todo-while-closed' }, [whileClosed, 'Also remind me when To Do is closed']),
      make('p', { className: 'todo-hint', text: 'To Do then starts with your computer and waits in the notification area. This is the same for every task.' }),
      make('label', {}, ['Due date', due]),
      make('label', {}, ['Repeat', repeat]),
      make('label', {}, ['List', list]),
      make('label', {}, ['Priority', priority]),
      files,
      make('label', {}, ['Note', notes]),
      remove
    ]);
    return { box, whileClosed, files, addFile, title, steps, addStep, newStep, myDay, important, reminder, due, repeat, list, priority, notes };
  }

  function fillDetails() {
    const task = taskNow();
    if (!task) {
      if (pane.isOpen('task')) pane.hide();
      return;
    }
    details.title.value = task.title;
    fillSteps(task);
    fillFiles(task);
    details.reminder.value = task.remindAt || '';
    details.repeat.value = task.repeat || '';
    details.list.replaceChildren(make('option', { value: '', text: 'Tasks' }), ...myLists().map(list => make('option', { value: list.id, text: list.name })));
    details.list.value = task.listId || '';
    details.myDay.replaceChildren(frame.icon('sun', 16), task.myDay ? 'Added to My Day' : 'Add to My Day');
    details.myDay.setAttribute('aria-pressed', String(task.myDay === true));
    details.important.replaceChildren(frame.icon('star', 16), task.important ? 'Important' : 'Mark as important');
    details.important.setAttribute('aria-pressed', String(task.important === true));
    details.due.value = task.dueDate || '';
    details.priority.value = task.priority;
    details.notes.value = task.notes || '';
  }

  function openTask(id) {
    chosen = id;
    fillDetails();
    pane.show('task', 'Details');
    markChosen();
  }

  function markChosen() {
    document.querySelectorAll('.todo-task-card').forEach(card => card.classList.toggle('is-chosen', pane.isOpen('task') && card.dataset.taskId === chosen));
  }

  function arrangeNotes(card) {
    const task = todoTasks().find(item => item.id === card.dataset.taskId);
    const words = [];
    if (task.steps?.length) words.push(`${task.steps.filter(step => step.done).length} of ${task.steps.length}`);
    if (task.files?.length) words.push(`${task.files.length} ${task.files.length === 1 ? 'file' : 'files'}`);
    if (task.repeat) words.push(`Repeats: ${REPEATS.find(([id]) => id === task.repeat)[1].toLowerCase()}`);
    if (task.remindAt && !task.reminded && !task.completed) words.push(`Reminder ${clock(task.remindAt)}`);
    const list = myLists().find(item => item.id === task.listId);
    if (list && !openList()) words.unshift(list.name);
    if (!words.length) return;
    let meta = card.querySelector('.todo-task-meta');
    if (!meta) {
      meta = make('div', { className: 'todo-task-meta' });
      card.querySelector('.todo-task-text').append(meta);
    }
    meta.prepend(...words.map(text => make('span', { text })));
  }

  function arrange() {
    // Undo can take away the list that is open.
    if (state.todoView.startsWith('list:') && !openList()) return void showView('tasks');
    showLists();
    sendReminders();
    if (openList()) {
      $('todo-view-title').textContent = openList().name;
      $('todo-view-description').textContent = 'Right-click a list to rename or delete it.';
    }
    document.querySelectorAll('[data-todo-view]').forEach(button => {
      const view = button.dataset.todoView;
      button.querySelector('.todo-view-count').textContent = shown(view).length || '';
    });
    if (state.todoView === 'my-day')
      $('todo-view-description').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    document.querySelectorAll('.todo-task-card').forEach(card => {
      arrangeNotes(card);
      card.querySelector('.todo-task-text').addEventListener('click', () => openTask(card.dataset.taskId));
      card.tabIndex = 0;
      card.addEventListener('keydown', event => {
        if (event.key === 'Enter' && event.target === card) openTask(card.dataset.taskId);
      });
    });
    if (pane.isOpen('task')) fillDetails();
    markChosen();
  }

  const line = task =>
    [task.completed ? '[x]' : '[ ]', task.title, task.dueDate && `(due ${new Date(`${task.dueDate}T12:00:00`).toLocaleDateString()})`]
      .filter(Boolean)
      .join(' ');
  const visible = () =>
    service().filterTasks(todoTasks(), {
      view: state.todoView,
      query: state.todoQuery,
      today: today()
    });

  function start() {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLES);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    lists = make('div', { className: 'todo-lists' });
    lists.setAttribute('role', 'group');
    lists.setAttribute('aria-label', 'My lists');
    document.addEventListener('keydown', useShortcut);
    setTimeout(() => void beginReminders(), 600);
    window.BrightdeskTodoFiles.tidy(service().filesIn(todoTasks())).catch(error => console.warn('Unused files could not be removed.', error));
    const panel = $('todo-wrap');
    panel.classList.add('bd-panel');
    const side = panel.querySelector('.todo-sidebar');
    side.classList.add('bd-side');
    side.querySelectorAll('[data-todo-view]').forEach(button => {
      button.classList.add('bd-side-item');
      button.replaceChildren(
        frame.icon(ICONS[button.dataset.todoView], 17),
        make('span', { className: 'todo-view-name', text: button.textContent }),
        make('span', { className: 'todo-view-count' })
      );
    });
    side.append(lists);
    pane = frame.addPane(panel);
    details = makeDetails();
    pane.add('task', details.box);
    const add = $('todo-create-form');
    add.prepend(frame.icon('plus', 18));
    panel.querySelector('.todo-content').append(add);
    frame.start({
      id: 'todo',
      layout: 'bar',
      productName: 'Brightdesk To Do',
      files: false,
      searchBox: 'todo-search',
      statusFrom: 'todo-status',
      create: [{ caption: 'New list', drawing: 'outline', pick: newList }],
      exportCaption: 'Save tasks as CSV…',
      exportFile: () =>
        frame.saveCsv('My tasks', [
          ['Task', 'Done', 'Due', 'Repeat', 'List', 'Priority', 'Important', 'Steps', 'Note'],
          ...todoTasks().map(task => [
            task.title,
            task.completed ? 'Yes' : 'No',
            task.dueDate,
            REPEATS.find(([id]) => id === (task.repeat || ''))[1],
            myLists().find(list => list.id === task.listId)?.name || 'Tasks',
            task.priority,
            task.important ? 'Yes' : 'No',
            (task.steps || []).map(step => `${step.done ? '[x]' : '[ ]'} ${step.text}`).join('\n'),
            task.notes
          ])
        ]),
      read: () => JSON.stringify(state.docs),
      write: storeDocuments,
      restore: text => {
        state.docs = JSON.parse(text);
        renderTodoWorkspace();
      },
      subject: () => $('todo-view-title').textContent,
      emailText: () => visible().map(line).join('\n'),
      printed: () => [
        make('h1', { text: $('todo-view-title').textContent }),
        ...visible().map(task =>
          make('p', {
            text: [
              line(task).replace('[x]', '☑').replace('[ ]', '☐'),
              ...(task.steps || []).map(step => `     ${step.done ? '☑' : '☐'} ${step.text}`),
              task.notes
            ]
              .filter(Boolean)
              .join('\n')
          })
        )
      ],
      tabs: () => window.BrightdeskProductWindow.tabs,
      currentTab: () => 'home',
      openTab: () => {},
      renderRibbon: () => renderToolbar()
    });
  }

  window.BrightdeskProductWindow = Object.freeze({
    start,
    arrange,
    tabs: [['home', 'Home']],
    renderRibbon(toolbar) {
      bar(toolbar, 'plus', 'Add a task', () => $('todo-new-title').focus()).classList.add('is-main');
      bar(toolbar, 'list', 'New list', () => void newList());
      const font = $('todo-font-family');
      if (font) {
        frame.choice(toolbar, {
          caption: 'Font',
          width: 150,
          value: font.value,
          choices: [...font.options].map(option => [option.value, option.text]),
          pick: value => {
            window.BrightdeskTodoTypography.showFont(font, value);
            font.dispatchEvent(new Event('change'));
          }
        });
      }
      const size = $('todo-font-size');
      if (size)
        frame.choice(toolbar, {
          caption: 'Font size',
          width: 62,
          value: size.value,
          choices: [...size.options].map(option => [option.value, option.text]),
          pick: value => {
            window.BrightdeskDocumentText.showChoice(size, value);
            size.dispatchEvent(new Event('change'));
          }
        });
      bar(toolbar, 'email', 'Email tasks', () => void frame.email(false));
      window.BrightdeskDictation.addTool(toolbar, undefined, 'small');
      frame.addAppearanceMenu(toolbar);
    }
  });
})();
