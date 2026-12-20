const test = require('node:test');
const assert = require('node:assert/strict');
const todo = require('../src/todo-service.js');
const { understand } = require('../src/todo-dates.js');

// A Sunday.
const today = '2026-12-20';
const now = '2026-12-20T09:00:00.000Z';
const read = (title, more) => {
  const { title: left, dueDate, remindAt, repeat } = understand(title, { today, time: '09:00', ...more });
  return [left, dueDate, remindAt, repeat];
};

test('days are understood in the words of a task, and taken out of its name', () => {
  const days = {
    'Pay rent today': ['Pay rent', '2026-12-20'],
    'Pay rent tomorrow': ['Pay rent', '2026-12-21'],
    'Day after tomorrow call Ben': ['call Ben', '2026-12-22'],
    'Call Ben on Friday': ['Call Ben', '2026-12-25'],
    'Call Ben friday': ['Call Ben', '2026-12-25'],
    'Call Ben sunday': ['Call Ben', '2026-12-27'],
    'Call Ben next Tuesday': ['Call Ben', '2026-12-22'],
    'Tidy the shed next week': ['Tidy the shed', '2026-12-21'],
    'Tidy the shed next month': ['Tidy the shed', '2027-01-01'],
    'Post cards in 3 days': ['Post cards', '2026-12-23'],
    'Post cards in two weeks': ['Post cards', '2027-01-03'],
    'Post cards in a month': ['Post cards', '2027-01-20'],
    'Party on 31 December': ['Party', '2026-12-31'],
    'Party Jan 3rd': ['Party', '2027-01-03'],
    'Party on the 2nd of March 2028': ['Party', '2028-03-02'],
    'Renew, 2027-02-14, passport': ['Renew passport', '2027-02-14'],
    'Renew 3/2': ['Renew', '2027-02-03']
  };
  for (const [words, expected] of Object.entries(days)) assert.deepEqual(read(words).slice(0, 2), expected, words);
  assert.equal(read('Renew 3/2', { isMonthFirst: true })[1], '2027-03-02');
  assert.equal(understand('Call Ben next Tuesday', { today: '2026-12-21' }).dueDate, '2026-12-29');
});

test('times become reminders', () => {
  assert.deepEqual(read('Meet Ana tomorrow at 5pm'), ['Meet Ana', '2026-12-21', '2026-12-21T17:00', undefined]);
  assert.deepEqual(read('Meet Ana at 17:30'), ['Meet Ana', today, '2026-12-20T17:30', undefined]);
  assert.deepEqual(read('Meet Ana 8.15 am'), ['Meet Ana', '2026-12-21', '2026-12-21T08:15', undefined], 'a time that is past is tomorrow');
  assert.deepEqual(read('Lunch friday noon'), ['Lunch', '2026-12-25', '2026-12-25T12:00', undefined]);
  assert.deepEqual(read('Film tonight'), ['Film', today, '2026-12-20T20:00', undefined]);
});

test('repeats are understood', () => {
  assert.deepEqual(read('Water plants every day'), ['Water plants', today, undefined, 'daily']);
  assert.deepEqual(read('Bins out every Thursday at 7pm'), ['Bins out', '2026-12-24', '2026-12-24T19:00', 'weekly']);
  assert.deepEqual(read('Pay rent every month on 1 January'), ['Pay rent', '2027-01-01', undefined, 'monthly']);
  assert.deepEqual(read('Stand-up every weekday'), ['Stand-up', today, undefined, 'weekdays']);
});

test('ordinary words are left alone', () => {
  for (const words of [
    'Buy sun cream',
    'Ask May about the cake',
    'Read 1984',
    'March the band',
    'Daylight bulbs',
    'Order 12 eggs',
    'Fix gate 3/45',
    'Room 25:99',
    'Tomorrow',
    '31 February party',
    'Mondayish mood'
  ])
    assert.deepEqual(read(words), [words, undefined, undefined, undefined], words);
});

test('lists can be put in groups, and a group can go without its lists', () => {
  let lists = todo.addList(todo.addList([], 'Shopping', { id: 'a' }), 'Work', {
    id: 'b'
  });
  let groups = todo.addGroup([], 'Home', { id: 'g' });
  lists = todo.moveList(lists, 'a', 'g');
  assert.deepEqual(todo.sideOf(lists, groups), [{ list: lists[1] }, { group: groups[0], lists: [lists[0]] }]);
  groups = todo.changeGroup(groups, 'g', { name: 'House', closed: true });
  assert.deepEqual(groups, [{ id: 'g', name: 'House', closed: true }]);
  assert.throws(() => todo.addGroup(groups, ' house '), /already/);
  const after = todo.deleteGroup(lists, groups, 'g');
  assert.deepEqual(
    [after.groups, after.lists.map(list => [list.name, list.groupId])],
    [
      [],
      [
        ['Shopping', undefined],
        ['Work', undefined]
      ]
    ]
  );
  assert.equal(todo.sideOf([{ id: 'x', name: 'Lost', groupId: 'gone' }], []).length, 1, 'a list without its group is still shown');
});

test('My Day is empty again on a new day, and yesterday is suggested', () => {
  const make = (id, more) => todo.createTask({ title: id, ...more }, { now, id, today });
  const tasks = [make('kept', { myDay: true }), make('done', { myDay: true }), make('other')];
  tasks[1] = todo.setCompleted(tasks[1], true, { now });
  assert.equal(todo.startDay(tasks, today), tasks, 'nothing changes on the same day');
  const next = todo.startDay(tasks, '2026-12-21');
  assert.deepEqual(
    next.map(task => task.myDay),
    [false, false, false]
  );
  assert.deepEqual(
    todo.suggestions(next, '2026-12-21').map(part => [part.name, part.tasks.map(task => task.id)]),
    [
      ['From your last day', ['kept']],
      ['Added lately', ['other']]
    ]
  );
  const old = [{ ...make('old', { myDay: true }), myDayOn: undefined }];
  assert.equal(todo.startDay(old, today)[0].myDayOn, today, 'work from before this was kept counts from today');
  assert.equal(todo.startDay(old, today)[0].myDay, true);
});

test('suggestions show each open task once, the most pressing first', () => {
  const make = (id, more) => todo.createTask({ title: id, ...more }, { now: more?.now || now, id, today });
  const old = '2026-01-01T09:00:00.000Z';
  const tasks = [
    make('late', { dueDate: '2026-12-18', important: true }),
    make('soon', { dueDate: '2026-12-23' }),
    make('far', { dueDate: '2027-05-01', now: old }),
    make('star', { important: true, now: old }),
    make('quiet', { now: old }),
    make('here', { dueDate: today, myDay: true }),
    make('now', { dueDate: today })
  ];
  assert.deepEqual(
    todo.suggestions(tasks, today).map(part => [part.name, part.tasks.map(task => task.id)]),
    [
      ['Due or overdue', ['late', 'now']],
      ['Coming up', ['soon']],
      ['Important', ['star']]
    ]
  );
});
