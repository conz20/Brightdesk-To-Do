// Order, copies of lists, icons, categories, several tasks at once, putting off reminders, and backgrounds. Only the rules.
((root, factory) => {
  if (typeof module === 'object' && module.exports) module.exports = factory(() => require('./todo-service'));
  else root.BrightdeskTodoExtras = factory(() => root.BrightdeskTodoService);
})(typeof window === 'undefined' ? globalThis : window, service => {
  'use strict';

  const newId = () => globalThis.crypto.randomUUID();
  const without = (item, name) => Object.fromEntries(Object.entries(item).filter(([key]) => key !== name));
  const nameOf = (value, others, what) => {
    const name = String(value ?? '').trim();
    if (!name) throw new Error(`Give the ${what} a name.`);
    if (name.length > 40) throw new Error(`The name of a ${what} has at most 40 letters.`);
    if (others.some(other => other.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error(`There is already a ${what} with that name.`);
    return name;
  };

  /* ---------- order ---------- */
  const SORTS = [
    ['due', 'Due date'],
    ['important', 'Importance'],
    ['title', 'Alphabetically'],
    ['priority', 'Priority'],
    ['created', 'Newest first']
  ];
  const RANK = { high: 0, normal: 1, low: 2 };
  const words = new Intl.Collator(undefined, {
    numeric: true,
    sensitivity: 'base'
  });
  const COMPARE = {
    due: (one, two) => one.dueDate.localeCompare(two.dueDate),
    important: (one, two) => Number(two.important === true) - Number(one.important === true),
    title: (one, two) => words.compare(one.title, two.title),
    priority: (one, two) => RANK[one.priority] - RANK[two.priority],
    created: (one, two) => String(two.createdAt).localeCompare(String(one.createdAt))
  };
  // Tasks that are equal keep the order they had.
  function sortTasks(tasks, sort) {
    const compare = COMPARE[sort?.by];
    if (!compare) return tasks;
    const way = sort.isDown ? -1 : 1;
    if (sort.by !== 'due') return [...tasks].sort((one, two) => way * compare(one, two));
    return [...tasks.filter(task => task.dueDate).sort((one, two) => way * compare(one, two)), ...tasks.filter(task => !task.dueDate)];
  }

  /* ---------- lists ---------- */
  function duplicateList(lists, tasks, id, options = {}) {
    const at = lists.findIndex(list => list.id === id);
    if (at < 0) throw new Error('That list was not found.');
    const taken = new Set(lists.map(list => list.name.toLocaleLowerCase()));
    const first = `${lists[at].name.slice(0, 70)} copy`;
    let name = first;
    for (let number = 2; taken.has(name.toLocaleLowerCase()); number += 1) name = `${first} ${number}`;
    const list = { ...lists[at], id: newId(), name };
    const stamp = new Date(options.now || Date.now()).toISOString();
    const copies = tasks
      .filter(task => task.listId === id)
      .map(task => ({
        ...without(task, 'repeatedAs'),
        id: newId(),
        listId: list.id,
        steps: (task.steps || []).map(step => ({ ...step, id: newId() })),
        createdAt: stamp,
        updatedAt: stamp
      }));
    return {
      lists: [...lists.slice(0, at + 1), list, ...lists.slice(at + 1)],
      tasks: [...tasks, ...copies],
      id: list.id
    };
  }
  const ICONS = [
    ['list', 'List'],
    ['home', 'Home'],
    ['cart', 'Shopping'],
    ['food', 'Food'],
    ['work', 'Work'],
    ['school', 'School'],
    ['book', 'Reading'],
    ['plane', 'Travel'],
    ['car', 'Car'],
    ['money', 'Money'],
    ['health', 'Health'],
    ['sport', 'Sport'],
    ['gift', 'Gifts'],
    ['party', 'Party'],
    ['people', 'People'],
    ['pet', 'Pets'],
    ['leaf', 'Garden'],
    ['tool', 'Repairs'],
    ['music', 'Music'],
    ['film', 'Films'],
    ['computer', 'Computer'],
    ['idea', 'Ideas'],
    ['star', 'Favourites'],
    ['sun', 'Holidays']
  ];
  function setListIcon(lists, id, icon) {
    if (!ICONS.some(([name]) => name === icon)) throw new Error('Choose an icon for the list.');
    return lists.map(list => (list.id !== id ? list : icon === 'list' ? without(list, 'icon') : { ...list, icon }));
  }

  /* ---------- steps ---------- */
  function stepToTask(tasks, taskId, stepId, options = {}) {
    const at = tasks.findIndex(task => task.id === taskId);
    const step = tasks[at]?.steps?.find(item => item.id === stepId);
    if (!step) throw new Error('That step was not found.');
    const made = service().createTask({ title: step.text, listId: tasks[at].listId }, options);
    const task = step.done ? service().setCompleted(made, true, options) : made;
    return [...tasks.slice(0, at), service().removeStep(tasks[at], stepId, options), task, ...tasks.slice(at + 1)];
  }

  /* ---------- several tasks at once ---------- */
  function updateMany(tasks, chosen, { completed, addCategory, removeCategory, ...patch }, options = {}) {
    let next = tasks.map(task => {
      if (!chosen.includes(task.id)) return task;
      const changed = Object.keys(patch).length ? service().updateTask(task, patch, options) : task;
      if (!addCategory && !removeCategory) return changed;
      return setCategories(changed, [...(task.categories || []).filter(id => id !== removeCategory), ...(addCategory ? [addCategory] : [])]);
    });
    if (completed !== undefined) for (const id of chosen) next = service().completeInList(next, id, completed, options);
    return next;
  }
  const deleteMany = (tasks, chosen) => tasks.filter(task => !chosen.includes(task.id));

  /* ---------- categories ---------- */
  const COLOURS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'brown', 'grey'];
  const FIRST = [
    ['blue', 'Blue category'],
    ['green', 'Green category'],
    ['orange', 'Orange category'],
    ['purple', 'Purple category'],
    ['red', 'Red category'],
    ['yellow', 'Yellow category']
  ];
  const categoriesOf = kept => (Array.isArray(kept) ? kept : FIRST.map(([id, name]) => ({ id, name, colour: id })));
  const colourOf = value => {
    if (!COLOURS.includes(value)) throw new Error('Choose a colour for the category.');
    return value;
  };
  const addCategory = (list, { name, colour }, options = {}) => {
    if (list.length >= 25) throw new Error('There are at most 25 categories.');
    return [
      ...list,
      {
        id: options.id || newId(),
        name: nameOf(name, list, 'category'),
        colour: colourOf(colour)
      }
    ];
  };
  const changeCategory = (list, id, patch) =>
    list.map(item =>
      item.id !== id
        ? item
        : {
            ...item,
            ...(patch.name === undefined
              ? {}
              : {
                  name: nameOf(
                    patch.name,
                    list.filter(other => other.id !== id),
                    'category'
                  )
                }),
            ...(patch.colour === undefined ? {} : { colour: colourOf(patch.colour) })
          }
    );
  function setCategories(task, ids) {
    const categories = [...new Set(ids)];
    return categories.length ? { ...task, categories } : without(task, 'categories');
  }
  const deleteCategory = (list, tasks, id) => ({
    categories: list.filter(item => item.id !== id),
    tasks: tasks.map(task =>
      task.categories?.includes(id)
        ? setCategories(
            task,
            task.categories.filter(other => other !== id)
          )
        : task
    )
  });

  /* ---------- putting off a reminder ---------- */
  const two = value => String(value).padStart(2, '0');
  const local = date => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
  function snoozeTimes(now) {
    const on = (days, hour) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, 0);
    return [
      { caption: 'In 10 minutes', at: local(new Date(now.getTime() + 600000)) },
      { caption: 'In an hour', at: local(new Date(now.getTime() + 3600000)) },
      ...(now.getHours() < 17 ? [{ caption: 'This evening', at: local(on(0, 18)) }] : []),
      { caption: 'Tomorrow morning', at: local(on(1, 9)) },
      { caption: 'Next week', at: local(on(7, 9)) }
    ];
  }

  /* ---------- the number on the taskbar ---------- */
  const COUNTS = [
    ['due', 'Tasks due today or late'],
    ['my-day', 'Tasks in My Day'],
    ['none', 'No number']
  ];
  function countFor(tasks, kind = 'due', today = new Date().toLocaleDateString('en-CA')) {
    if (kind === 'none') return 0;
    return tasks.filter(task => !task.completed && (kind === 'my-day' ? task.myDay : task.dueDate && task.dueDate <= today)).length;
  }

  /* ---------- backgrounds ---------- */
  const LOOKS = [
    ['garden', 'Garden', ''],
    ['ocean', 'Ocean', '#1f6f9c'],
    ['forest', 'Forest', '#2e6b45'],
    ['plum', 'Plum', '#6d4a86'],
    ['brick', 'Brick', '#9a4a3c'],
    ['slate', 'Slate', '#4b5866'],
    ['rose', 'Rose', '#a04a6e']
  ];
  function setLook(looks, view, look) {
    const isRight = !look || (look.kind === 'photo' && typeof look.id === 'string') || (look.kind === 'colour' && LOOKS.some(([id]) => id === look.id));
    if (!isRight) throw new Error('Choose a background.');
    const rest = without(looks || {}, view);
    return look && look.id !== 'garden' ? { ...rest, [view]: look } : rest;
  }
  const photosIn = looks =>
    Object.values(looks || {})
      .filter(look => look.kind === 'photo')
      .map(look => look.id);

  return Object.freeze({
    SORTS,
    ICONS,
    COLOURS,
    COUNTS,
    LOOKS,
    sortTasks,
    duplicateList,
    setListIcon,
    stepToTask,
    updateMany,
    deleteMany,
    categoriesOf,
    addCategory,
    changeCategory,
    deleteCategory,
    setCategories,
    snoozeTimes,
    countFor,
    setLook,
    photosIn
  });
});
