(function attachBrightdeskTodoService(root) {
  'use strict';

  const priorities = new Set(['low', 'normal', 'high']);
  const repeats = new Set(['daily', 'weekdays', 'weekly', 'monthly', 'yearly']);

  const extras = () => (typeof module !== 'undefined' && module.exports ? require('./todo-extras') : root.BrightdeskTodoExtras);

  function timestamp(value) {
    const date = value instanceof Date ? value : new Date(value || Date.now());
    if (Number.isNaN(date.getTime())) throw new Error('A valid date is required.');
    return date.toISOString();
  }

  function validateDueDate(value) {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new Error('Enter a valid due date.');
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      throw new Error('Enter a valid due date.');
    }
    return value;
  }

  function validateTitle(value) {
    const title = String(value ?? '').trim();
    if (!title) throw new Error('A task title is required.');
    if (title.length > 240) throw new Error('Task titles must be 240 characters or fewer.');
    return title;
  }

  function validatePriority(value) {
    const priority = value ?? 'normal';
    if (!priorities.has(priority)) throw new Error('Choose low, normal or high priority.');
    return priority;
  }

  function makeId() {
    if (root.crypto && typeof root.crypto.randomUUID === 'function') return root.crypto.randomUUID();
    return `task-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function validateRepeat(value) {
    const repeat = value || '';
    if (repeat && !repeats.has(repeat)) throw new Error('Choose how often this task should repeat.');
    return repeat;
  }

  function validateReminder(value) {
    if (!value) return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || Number.isNaN(new Date(value).getTime())) {
      throw new Error('Enter a valid reminder date and time.');
    }
    return value;
  }

  const dayText = date => date.toISOString().slice(0, 10);
  const localToday = () => new Date().toLocaleDateString('en-CA');

  // anchorDay keeps a task from the 31st on the 31st, even after a shorter month.
  function nextDueDate(dueDate, repeat, anchorDay = Number(dueDate.slice(8))) {
    const date = new Date(`${dueDate}T00:00:00.000Z`);
    if (repeat === 'monthly' || repeat === 'yearly') {
      const month = date.getUTCMonth() + (repeat === 'monthly' ? 1 : 12);
      const lastDay = new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate();
      return dayText(new Date(Date.UTC(date.getUTCFullYear(), month, Math.min(anchorDay, lastDay))));
    }
    date.setUTCDate(date.getUTCDate() + (repeat === 'weekly' ? 7 : 1));
    if (repeat === 'weekdays') while ([0, 6].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate() + 1);
    return dayText(date);
  }

  function stepText(value) {
    const text = String(value ?? '').trim();
    if (!text) throw new Error('Write something for this step.');
    if (text.length > 240) throw new Error('Steps must be 240 characters or fewer.');
    return text;
  }
  const stepsOf = task => (Array.isArray(task.steps) ? task.steps : []);

  function addStep(task, text, options = {}) {
    return {
      ...task,
      steps: [...stepsOf(task), { id: options.id || makeId(), text: stepText(text), done: false }],
      updatedAt: timestamp(options.now)
    };
  }

  function updateStep(task, stepId, patch = {}, options = {}) {
    const steps = stepsOf(task).map(step =>
      step.id !== stepId
        ? step
        : {
            ...step,
            text: patch.text === undefined ? step.text : stepText(patch.text),
            done: patch.done === undefined ? step.done : patch.done === true
          }
    );
    return { ...task, steps, updatedAt: timestamp(options.now) };
  }

  function removeStep(task, stepId, options = {}) {
    return {
      ...task,
      steps: stepsOf(task).filter(step => step.id !== stepId),
      updatedAt: timestamp(options.now)
    };
  }

  const filesOf = task => (Array.isArray(task.files) ? task.files : []);
  const addFiles = (task, files, options = {}) => ({ ...task, files: [...filesOf(task), ...files], updatedAt: timestamp(options.now) });
  const removeFile = (task, id, options = {}) => ({ ...task, files: filesOf(task).filter(file => file.id !== id), updatedAt: timestamp(options.now) });
  const filesIn = tasks => tasks.flatMap(task => filesOf(task).map(file => file.id));

  function createTask(input = {}, options = {}) {
    const now = timestamp(options.now);
    return {
      id: options.id || makeId(),
      title: validateTitle(input.title),
      notes: String(input.notes ?? ''),
      dueDate: validateDueDate(input.dueDate),
      priority: validatePriority(input.priority),
      important: input.important === true,
      myDay: input.myDay === true,
      ...(input.myDay === true ? { myDayOn: options.today || localToday() } : {}),
      listId: input.listId || null,
      repeat: validateRepeat(input.repeat),
      remindAt: validateReminder(input.remindAt),
      reminded: false,
      steps: [],
      completed: false,
      completedAt: null,
      createdAt: now,
      updatedAt: now
    };
  }

  function updateTask(task, patch = {}, options = {}) {
    if (!task || typeof task !== 'object' || !task.id) throw new Error('A valid task is required.');
    const updated = { ...task };
    if (Object.prototype.hasOwnProperty.call(patch, 'title')) updated.title = validateTitle(patch.title);
    if (Object.prototype.hasOwnProperty.call(patch, 'notes')) updated.notes = String(patch.notes ?? '');
    if (Object.prototype.hasOwnProperty.call(patch, 'dueDate')) updated.dueDate = validateDueDate(patch.dueDate);
    if (Object.prototype.hasOwnProperty.call(patch, 'priority')) updated.priority = validatePriority(patch.priority);
    if (Object.prototype.hasOwnProperty.call(patch, 'important')) updated.important = patch.important === true;
    if (Object.prototype.hasOwnProperty.call(patch, 'myDay')) {
      updated.myDay = patch.myDay === true;
      if (updated.myDay) updated.myDayOn = options.today || localToday();
      else delete updated.myDayOn;
      delete updated.lastDay;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'listId')) updated.listId = patch.listId || null;
    if (Object.prototype.hasOwnProperty.call(patch, 'repeat')) updated.repeat = validateRepeat(patch.repeat);
    if (Object.prototype.hasOwnProperty.call(patch, 'reminded')) updated.reminded = patch.reminded === true;
    if (Object.prototype.hasOwnProperty.call(patch, 'remindAt')) {
      updated.remindAt = validateReminder(patch.remindAt);
      updated.reminded = false;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'dueDate')) {
      delete updated.repeatDay;
      if (!updated.dueDate && !patch.repeat) updated.repeat = '';
    }
    if (updated.repeat && !updated.dueDate) updated.dueDate = options.today || localToday();
    updated.updatedAt = timestamp(options.now);
    return updated;
  }

  // Finishing a repeating task leaves the finished one in place and adds the next.
  function completeInList(tasks, id, completed, options = {}) {
    const task = tasks.find(item => item.id === id);
    if (!task) return tasks;
    const finished = setCompleted(task, completed, options);
    const next = tasks.map(item => (item.id === id ? finished : item));
    if (!finished.completed || !task.repeat || !task.dueDate || next.some(item => item.id === task.repeatedAs)) return next;
    const today = options.today || localToday();
    const repeatDay = task.repeatDay || Number(task.dueDate.slice(8));
    let dueDate = nextDueDate(task.dueDate, task.repeat, repeatDay);
    while (dueDate <= today) dueDate = nextDueDate(dueDate, task.repeat, repeatDay);
    const copy = {
      ...(task.categories ? { categories: task.categories } : {}),
      ...createTask(
        {
          ...task,
          dueDate,
          myDay: false,
          remindAt: task.remindAt ? `${dueDate}${task.remindAt.slice(10)}` : null
        },
        options
      ),
      repeatDay,
      ...(filesOf(task).length ? { files: filesOf(task) } : {}),
      steps: stepsOf(task).map(step => ({
        ...step,
        id: makeId(),
        done: false
      }))
    };
    finished.repeatedAs = copy.id;
    return [...next, copy];
  }

  function dueReminders(tasks, now) {
    return tasks.filter(task => task.remindAt && !task.reminded && !task.completed && task.remindAt <= now);
  }

  // My Day starts empty every day. What was left open is remembered, so it can be suggested.
  function startDay(tasks, today) {
    if (!tasks.some(task => task.myDay && task.myDayOn !== today)) return tasks;
    return tasks.map(task => {
      if (!task.myDay) return task.lastDay ? without(task, 'lastDay') : task;
      if (!task.myDayOn) return { ...task, myDayOn: today };
      if (task.myDayOn === today) return task;
      return { ...without(task, 'myDayOn'), myDay: false, ...(task.completed ? {} : { lastDay: task.myDayOn }) };
    });
  }
  const without = (task, name) => Object.fromEntries(Object.entries(task).filter(([key]) => key !== name));
  const daysFrom = (day, count) => {
    const date = new Date(`${day}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + count);
    return dayText(date);
  };
  // Open tasks that could be done today. Each is in one part only.
  function suggestions(tasks, today) {
    const parts = [
      ['Due or overdue', task => task.dueDate && task.dueDate <= today],
      ['From your last day', task => Boolean(task.lastDay)],
      ['Coming up', task => task.dueDate && task.dueDate <= daysFrom(today, 5)],
      ['Important', task => task.important],
      ['Added lately', task => !task.dueDate && String(task.createdAt).slice(0, 10) >= daysFrom(today, -7)]
    ].map(([name, fits]) => ({ name, fits, tasks: [] }));
    for (const task of filterTasks(tasks, { today })) {
      if (task.myDay) continue;
      parts.find(part => part.fits(task))?.tasks.push(task);
    }
    return parts.filter(part => part.tasks.length).map(({ name, tasks: found }) => ({ name, tasks: found.slice(0, 12) }));
  }

  /* ---------- groups of lists ---------- */
  function groupName(groups, value, exceptId) {
    const name = String(value ?? '').trim();
    if (!name) throw new Error('A group name is required.');
    if (name.length > 80) throw new Error('Group names must be 80 characters or fewer.');
    if (groups.some(group => group.id !== exceptId && group.name.toLocaleLowerCase() === name.toLocaleLowerCase()))
      throw new Error('You already have a group with that name.');
    return name;
  }
  const addGroup = (groups, name, options = {}) => [...groups, { id: options.id || makeId(), name: groupName(groups, name), closed: false }];
  const changeGroup = (groups, id, patch) =>
    groups.map(group =>
      group.id === id
        ? {
            ...group,
            ...(patch.name === undefined ? {} : { name: groupName(groups, patch.name, id) }),
            ...(patch.closed === undefined ? {} : { closed: patch.closed === true })
          }
        : group
    );
  const moveList = (lists, id, groupId) => lists.map(list => (list.id === id ? { ...without(list, 'groupId'), ...(groupId ? { groupId } : {}) } : list));
  // Lists outlive their group.
  const deleteGroup = (lists, groups, id) => ({
    groups: groups.filter(group => group.id !== id),
    lists: lists.map(list => (list.groupId === id ? without(list, 'groupId') : list))
  });
  // What the side shows: lists on their own first, then each group with its lists.
  function sideOf(lists, groups) {
    const known = new Set(groups.map(group => group.id));
    return [
      ...lists.filter(list => !known.has(list.groupId)).map(list => ({ list })),
      ...groups.map(group => ({ group, lists: lists.filter(list => list.groupId === group.id) }))
    ];
  }

  function listName(lists, value, exceptId) {
    const name = String(value ?? '').trim();
    if (!name) throw new Error('A list name is required.');
    if (name.length > 80) throw new Error('List names must be 80 characters or fewer.');
    if (lists.some(list => list.id !== exceptId && list.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      throw new Error('You already have a list with that name.');
    }
    return name;
  }
  const addList = (lists, name, options = {}) => [...lists, { id: options.id || makeId(), name: listName(lists, name) }];
  const renameList = (lists, id, name) => lists.map(list => (list.id === id ? { ...list, name: listName(lists, name, id) } : list));
  // Tasks outlive their list, so deleting a list never deletes work.
  const deleteList = (lists, tasks, id) => ({
    lists: lists.filter(list => list.id !== id),
    tasks: tasks.map(task => (task.listId === id ? { ...task, listId: null } : task))
  });

  function setCompleted(task, completed, options = {}) {
    const isCompleted = completed === true;
    if (task.completed === isCompleted) return task;
    const now = timestamp(options.now);
    return {
      ...task,
      completed: isCompleted,
      completedAt: isCompleted ? now : null,
      updatedAt: now
    };
  }

  function deleteTask(tasks, id) {
    return (Array.isArray(tasks) ? tasks : []).filter(task => task.id !== id);
  }

  // The words a search looks through. Rust is given the same text, so both find the same tasks.
  function searchText(task, categories = []) {
    const named = categories.filter(item => task.categories?.includes(item.id)).map(item => item.name);
    return [task.title, task.notes, ...named].map(value => String(value ?? '')).join(' ');
  }

  function filterTasks(tasks, options = {}, matchedTaskIds) {
    const view = options.view || 'tasks';
    const query = String(options.query || '')
      .trim()
      .toLocaleLowerCase();
    const matched = Array.isArray(matchedTaskIds) ? new Set(matchedTaskIds) : null;
    const today = options.today || new Date().toISOString().slice(0, 10);
    const filtered = (Array.isArray(tasks) ? tasks : []).filter(task => {
      if (view === 'completed' ? !task.completed : task.completed) return false;
      if (view === 'my-day' && !task.myDay) return false;
      if (view === 'important' && !task.important) return false;
      if (view === 'planned' && !task.dueDate) return false;
      if (view.startsWith('list:') && task.listId !== view.slice(5)) return false;
      if (query && !(matched ? matched.has(task.id) : searchText(task, options.categories).toLocaleLowerCase().includes(query))) return false;
      return true;
    });
    filtered.sort((a, b) => {
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
      return String(a.createdAt).localeCompare(String(b.createdAt));
    });
    return options.sort ? extras().sortTasks(filtered, options.sort) : filtered;
  }

  const service = {
    createTask,
    updateTask,
    setCompleted,
    completeInList,
    deleteTask,
    filterTasks,
    searchText,
    nextDueDate,
    dueReminders,
    addStep,
    updateStep,
    removeStep,
    addFiles,
    removeFile,
    filesIn,
    addList,
    renameList,
    deleteList,
    addGroup,
    changeGroup,
    moveList,
    deleteGroup,
    sideOf,
    startDay,
    suggestions
  };
  root.BrightdeskTodoService = service;
  if (typeof module !== 'undefined' && module.exports) module.exports = service;
})(typeof globalThis !== 'undefined' ? globalThis : window);
