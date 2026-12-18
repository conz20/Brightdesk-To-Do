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
  let pane = null;
  let details = null;
  let chosen = null;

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
    const box = make('div', { className: 'todo-details' }, [
      title,
      myDay,
      important,
      make('label', {}, ['Due date', due]),
      make('label', {}, ['Priority', priority]),
      make('label', {}, ['Note', notes]),
      remove
    ]);
    return { box, title, myDay, important, due, priority, notes };
  }

  function fillDetails() {
    const task = taskNow();
    if (!task) {
      if (pane.isOpen('task')) pane.hide();
      return;
    }
    details.title.value = task.title;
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

  function arrange() {
    document.querySelectorAll('[data-todo-view]').forEach(button => {
      const view = button.dataset.todoView;
      button.querySelector('.todo-view-count').textContent = shown(view).length || '';
    });
    if (state.todoView === 'my-day')
      $('todo-view-description').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    document.querySelectorAll('.todo-task-card').forEach(card => {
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
      exportCaption: 'Save tasks as CSV…',
      exportFile: () =>
        frame.saveCsv('My tasks', [
          ['Task', 'Done', 'Due', 'Priority', 'Important', 'Note'],
          ...todoTasks().map(task => [task.title, task.completed ? 'Yes' : 'No', task.dueDate, task.priority, task.important ? 'Yes' : 'No', task.notes])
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
            text: `${line(task).replace('[x]', '☑').replace('[ ]', '☐')}${task.notes ? `\n${task.notes}` : ''}`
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
      const font = $('todo-font-family');
      if (font) {
        frame.choice(toolbar, {
          caption: 'Font',
          width: 150,
          value: font.value,
          choices: [...font.options].map(option => [option.value, option.text]),
          pick: value => {
            font.value = value;
            font.dispatchEvent(new Event('change'));
          }
        });
      }
      bar(toolbar, 'email', 'Email tasks', () => void frame.email(false));
      window.BrightdeskDictation.addTool(toolbar, undefined, 'small');
      frame.addAppearanceMenu(toolbar);
    }
  });
})();
