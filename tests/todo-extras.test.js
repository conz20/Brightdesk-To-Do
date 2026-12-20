'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../src/todo-service.js');
const extras = require('../src/todo-extras.js');
const { cleanCount, createTaskCount } = require('../src/task-count.js');

const now = '2026-12-20T10:00:00.000Z';
const make = (id, more = {}, at = now) => ({
  ...service.createTask({ title: id, ...more }, { id, now: at }),
  ...more
});
const ids = tasks => tasks.map(task => task.id);

/* ---------- order ---------- */
test('tasks are put in the order a person chooses', () => {
  const tasks = [
    make('Milk', { dueDate: '2026-12-22', priority: 'low' }, '2026-12-03T10:00:00.000Z'),
    make('apples 10', { important: true }, '2026-12-02T10:00:00.000Z'),
    make('Apples 9', { dueDate: '2026-12-21', priority: 'high' }, '2026-12-04T10:00:00.000Z')
  ];
  const order = (by, isDown) => ids(extras.sortTasks(tasks, { by, isDown }));
  assert.deepEqual(order('title'), ['Apples 9', 'apples 10', 'Milk']);
  assert.deepEqual(order('title', true), ['Milk', 'apples 10', 'Apples 9']);
  assert.deepEqual(order('due'), ['Apples 9', 'Milk', 'apples 10']);
  // A task without a date stays last, whichever way round.
  assert.deepEqual(order('due', true), ['Milk', 'Apples 9', 'apples 10']);
  assert.deepEqual(order('important'), ['apples 10', 'Milk', 'Apples 9']);
  assert.deepEqual(order('created'), ['Apples 9', 'Milk', 'apples 10']);
  assert.deepEqual(order('priority'), ['Apples 9', 'apples 10', 'Milk']);
  assert.deepEqual(ids(extras.sortTasks(tasks, undefined)), ids(tasks));
  assert.deepEqual(ids(service.filterTasks(tasks, { view: 'tasks', sort: { by: 'title' } })), ['Apples 9', 'apples 10', 'Milk']);
});

/* ---------- lists ---------- */
test('a copy of a list has its own name, tasks and steps', () => {
  const lists = service.addList([], 'Trip', { id: 'l' }).map(list => ({ ...list, icon: 'plane', groupId: 'g' }));
  const tasks = [
    {
      ...make('Pack', { listId: 'l' }),
      steps: [{ id: 's', text: 'Socks', done: true }],
      repeatedAs: 'x'
    },
    make('Other')
  ];
  const one = extras.duplicateList(lists, tasks, 'l', { now });
  assert.deepEqual(
    one.lists.map(list => [list.name, list.icon, list.groupId]),
    [
      ['Trip', 'plane', 'g'],
      ['Trip copy', 'plane', 'g']
    ]
  );
  const copy = one.tasks.at(-1);
  assert.equal(one.tasks.length, 3);
  assert.equal(copy.listId, one.lists[1].id);
  assert.equal(copy.title, 'Pack');
  assert.notEqual(copy.id, tasks[0].id);
  assert.notEqual(copy.steps[0].id, 's');
  assert.equal(copy.repeatedAs, undefined);
  assert.equal(extras.duplicateList(one.lists, one.tasks, 'l').lists[1].name, 'Trip copy 2');
  assert.throws(() => extras.duplicateList(lists, tasks, 'gone'), /not found/);
});

test('a list keeps an icon that To Do knows', () => {
  const lists = service.addList([], 'Trip', { id: 'l' });
  assert.equal(extras.setListIcon(lists, 'l', 'plane')[0].icon, 'plane');
  assert.equal(extras.setListIcon(extras.setListIcon(lists, 'l', 'plane'), 'l', 'list')[0].icon, undefined);
  assert.throws(() => extras.setListIcon(lists, 'l', '<b>'), /icon/);
});

/* ---------- steps ---------- */
test('a step becomes a task in the same list', () => {
  const tasks = [
    {
      ...make('Party', { listId: 'l' }),
      steps: [
        { id: 'a', text: 'Cake', done: false },
        { id: 'b', text: 'Balloons', done: true }
      ]
    },
    make('Last')
  ];
  const next = extras.stepToTask(tasks, 'Party', 'b', { id: 'new', now });
  assert.deepEqual(ids(next), ['Party', 'new', 'Last']);
  assert.deepEqual([next[1].title, next[1].listId, next[1].completed], ['Balloons', 'l', true]);
  assert.deepEqual(
    next[0].steps.map(step => step.id),
    ['a']
  );
  assert.throws(() => extras.stepToTask(tasks, 'Party', 'z'), /not found/);
});

/* ---------- several tasks ---------- */
test('several tasks are changed, finished and deleted together', () => {
  const tasks = [make('a', { dueDate: '2026-12-20', repeat: 'daily' }), make('b'), make('c')];
  const options = { now, today: '2026-12-20' };
  const changed = extras.updateMany(tasks, ['a', 'b'], { important: true, listId: 'l', addCategory: 'red' }, options);
  assert.deepEqual(
    changed.map(task => [task.important, task.listId, task.categories]),
    [
      [true, 'l', ['red']],
      [true, 'l', ['red']],
      [false, null, undefined]
    ]
  );
  assert.deepEqual(extras.updateMany(changed, ['a'], { removeCategory: 'red' }, options)[0].categories, undefined);
  const done = extras.updateMany(tasks, ['a', 'b'], { completed: true }, options);
  assert.deepEqual(
    done.map(task => task.completed),
    [true, true, false, false]
  );
  assert.equal(done[3].dueDate, '2026-12-21');
  assert.deepEqual(ids(extras.deleteMany(tasks, ['a', 'c'])), ['b']);
  assert.throws(() => extras.updateMany(tasks, ['a'], { dueDate: 'soon' }, options), /due date/);
});

/* ---------- categories ---------- */
test('categories have names and colours, and tasks can be found by them', () => {
  let list = extras.categoriesOf(undefined);
  assert.equal(list.length, 6);
  list = extras.changeCategory(list, 'red', { name: 'Urgent' });
  assert.equal(list.find(item => item.id === 'red').name, 'Urgent');
  assert.throws(() => extras.changeCategory(list, 'blue', { name: 'urgent' }), /already/);
  assert.throws(() => extras.changeCategory(list, 'blue', { name: ' ' }), /name/);
  list = extras.addCategory(list, { name: 'Work', colour: 'teal' }, { id: 'w' });
  assert.deepEqual(list.at(-1), { id: 'w', name: 'Work', colour: 'teal' });
  assert.throws(() => extras.addCategory(list, { name: 'X', colour: 'url(x)' }), /colour/);
  const tasks = extras.updateMany([make('a'), make('b')], ['b'], { addCategory: 'w' }, { now });
  assert.deepEqual(ids(service.filterTasks(tasks, { query: 'work', categories: list })), ['b']);
  const after = extras.deleteCategory(list, tasks, 'w');
  assert.deepEqual([after.categories.length, after.tasks[1].categories], [6, undefined]);
});

/* ---------- later ---------- */
test('a reminder can be put off to times that make sense', () => {
  const times = text => extras.snoozeTimes(new Date(text)).map(({ caption, at }) => `${caption} ${at}`);
  assert.deepEqual(times('2026-12-20T09:07:30'), [
    'In 10 minutes 2026-12-20T09:17',
    'In an hour 2026-12-20T10:07',
    'This evening 2026-12-20T18:00',
    'Tomorrow morning 2026-12-21T09:00',
    'Next week 2026-12-27T09:00'
  ]);
  assert.ok(!times('2026-12-31T17:30:00').some(line => line.startsWith('This evening')));
  assert.ok(times('2026-12-31T23:55:00').includes('In 10 minutes 2027-01-01T00:05'));
});

/* ---------- the number on the taskbar ---------- */
test('the number counts what is open today', () => {
  const tasks = [
    make('late', { dueDate: '2026-12-18' }),
    make('today', { dueDate: '2026-12-20', myDay: true }),
    make('later', { dueDate: '2026-12-22', myDay: true }),
    { ...make('done', { dueDate: '2026-12-20' }), completed: true }
  ];
  const count = kind => extras.countFor(tasks, kind, '2026-12-20');
  assert.deepEqual([count('due'), count('my-day'), count('none'), count(undefined)], [2, 2, 0, 2]);
});

test('the desktop side only takes a count and a small picture', () => {
  const picture = `data:image/png;base64,${'A'.repeat(40)}`;
  assert.deepEqual(cleanCount(3, picture), { count: 3, picture });
  assert.deepEqual(cleanCount(0, ''), { count: 0, picture: '' });
  for (const [count, image] of [
    [-1, ''],
    [1.5, ''],
    ['3', ''],
    [100000, ''],
    [1, 'https://x.test/a.png'],
    [1, 'data:text/html;base64,AAAA'],
    [1, `data:image/png;base64,${'A'.repeat(70000)}`]
  ])
    assert.throws(() => cleanCount(count, image), /number of tasks/);
});

test('every system shows the number in its own way', () => {
  const seen = [];
  const electron = {
    app: { setBadgeCount: count => seen.push(['badge', count]) },
    nativeImage: { createFromDataURL: url => ({ url }) }
  };
  const window_ = {
    isDestroyed: () => false,
    setOverlayIcon: (image, words) => seen.push(['overlay', image?.url ?? null, words])
  };
  const picture = 'data:image/png;base64,AAAA';
  createTaskCount({
    electron,
    platform: 'linux',
    getWindow: () => window_
  }).show(4, picture);
  const windows = createTaskCount({
    electron,
    platform: 'win32',
    getWindow: () => window_
  });
  windows.show(1, picture);
  windows.show(0, '');
  createTaskCount({ electron, platform: 'win32', getWindow: () => null }).show(2, picture);
  assert.deepEqual(seen, [
    ['badge', 4],
    ['overlay', picture, '1 task'],
    ['overlay', null, '']
  ]);
});

/* ---------- backgrounds ---------- */
test('photos that are used as a background are kept', () => {
  const looks = {
    tasks: { kind: 'photo', id: 'p' },
    'my-day': { kind: 'colour', id: 'plum' }
  };
  assert.deepEqual(extras.photosIn(looks), ['p']);
  assert.deepEqual(extras.setLook(looks, 'tasks', null), {
    'my-day': { kind: 'colour', id: 'plum' }
  });
  assert.throws(() => extras.setLook(looks, 'tasks', { kind: 'colour', id: 'nope' }), /background/);
});
