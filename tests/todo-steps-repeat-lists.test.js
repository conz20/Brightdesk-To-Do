'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const todo = require('../src/todo-service.js');

const now = '2026-12-18T09:00:00.000Z';
const make = input => todo.createTask({ title: 'Water the beds', ...input }, { now, id: 'one' });

test('a task can be split into steps that are ticked, renamed and removed', () => {
  let task = todo.addStep(make(), '  Fill the can ', { id: 'a' });
  task = todo.addStep(task, 'Check the hose', { id: 'b' });
  task = todo.updateStep(task, 'a', { done: true });
  task = todo.updateStep(task, 'b', { text: 'Coil the hose' });
  assert.deepEqual(task.steps, [
    { id: 'a', text: 'Fill the can', done: true },
    { id: 'b', text: 'Coil the hose', done: false }
  ]);
  assert.deepEqual(
    todo.removeStep(task, 'a').steps.map(step => step.id),
    ['b']
  );
});

test('an empty step is refused', () => {
  assert.throws(() => todo.addStep(make(), '  '), /Write something for this step/);
});

test('a monthly task from the 31st goes back to the 31st after a short month', () => {
  let tasks = [make({ dueDate: '2027-01-31', repeat: 'monthly' })];
  tasks = todo.completeInList(tasks, 'one', true, { now, today: '2027-01-31', id: 'two' });
  tasks = todo.completeInList(tasks, 'two', true, { now, today: '2027-02-28', id: 'three' });
  assert.deepEqual(
    tasks.map(task => task.dueDate),
    ['2027-01-31', '2027-02-28', '2027-03-31']
  );
});

test('tasks saved before steps existed still take a step', () => {
  const old = make();
  delete old.steps;
  assert.equal(todo.addStep(old, 'First', { id: 'a' }).steps.length, 1);
});

test('the next date follows the repeat choice', () => {
  assert.equal(todo.nextDueDate('2026-12-18', 'daily'), '2026-12-19');
  assert.equal(todo.nextDueDate('2026-12-18', 'weekdays'), '2026-12-21');
  assert.equal(todo.nextDueDate('2026-12-18', 'weekly'), '2026-12-25');
  assert.equal(todo.nextDueDate('2026-12-18', 'monthly'), '2027-01-18');
  assert.equal(todo.nextDueDate('2028-02-29', 'yearly'), '2029-02-28');
});

test('a monthly task from the 31st lands on the last day of a short month', () => {
  assert.equal(todo.nextDueDate('2027-01-31', 'monthly'), '2027-02-28');
});

test('finishing a repeating task adds the next one with its steps cleared', () => {
  const task = todo.updateStep(todo.addStep(make({ dueDate: '2026-12-18', repeat: 'weekly', listId: 'home' }), 'Fill', { id: 'a' }), 'a', { done: true });
  const [done, next] = todo.completeInList([task], 'one', true, {
    now,
    today: '2026-12-18',
    id: 'two'
  });
  assert.equal(done.completed, true);
  assert.equal(next.id, 'two');
  assert.equal(next.completed, false);
  assert.equal(next.dueDate, '2026-12-25');
  assert.equal(next.repeat, 'weekly');
  assert.equal(next.listId, 'home');
  assert.deepEqual(
    next.steps.map(step => [step.text, step.done]),
    [['Fill', false]]
  );
});

test('an overdue repeating task moves to a date still to come', () => {
  const task = make({ dueDate: '2026-12-01', repeat: 'daily' });
  const [, next] = todo.completeInList([task], 'one', true, {
    now,
    today: '2026-12-18',
    id: 'two'
  });
  assert.equal(next.dueDate, '2026-12-19');
});

test('finishing a repeating task again after taking it back does not add a second copy', () => {
  const options = { now, today: '2026-12-18' };
  let tasks = [make({ dueDate: '2026-12-18', repeat: 'daily' })];
  tasks = todo.completeInList(tasks, 'one', true, { ...options, id: 'two' });
  tasks = todo.completeInList(tasks, 'one', false, options);
  tasks = todo.completeInList(tasks, 'one', true, { ...options, id: 'three' });
  assert.deepEqual(
    tasks.map(task => task.id),
    ['one', 'two']
  );
});

test('an ordinary task is finished without adding another', () => {
  assert.equal(todo.completeInList([make()], 'one', true, { now }).length, 1);
});

test('repeating needs a date, so one is set when there is none', () => {
  assert.equal(todo.updateTask(make(), { repeat: 'daily' }, { now, today: '2026-12-18' }).dueDate, '2026-12-18');
  assert.throws(() => todo.updateTask(make(), { repeat: 'hourly' }), /repeat/i);
});

test('taking the date away also stops the repeat', () => {
  assert.equal(
    todo.updateTask(make({ dueDate: '2026-12-18', repeat: 'daily' }), {
      dueDate: ''
    }).repeat,
    ''
  );
});

test('reminders that are due are found once', () => {
  const task = todo.updateTask(make(), { remindAt: '2026-12-18T09:30' });
  assert.deepEqual(todo.dueReminders([task], '2026-12-18T09:29'), []);
  assert.equal(todo.dueReminders([task], '2026-12-18T09:30').length, 1);
  assert.deepEqual(todo.dueReminders([todo.updateTask(task, { reminded: true })], '2026-12-18T10:00'), []);
  assert.deepEqual(todo.dueReminders([todo.setCompleted(task, true)], '2026-12-18T10:00'), []);
  assert.throws(() => todo.updateTask(task, { remindAt: 'soon' }), /reminder/i);
});

test('choosing a new reminder time reminds again', () => {
  const task = todo.updateTask(todo.updateTask(make(), { remindAt: '2026-12-18T09:30' }), { reminded: true });
  assert.equal(todo.updateTask(task, { remindAt: '2026-12-18T11:00' }).reminded, false);
});

test('a list of your own shows only its tasks', () => {
  const tasks = [make({ listId: 'home' }), todo.createTask({ title: 'Elsewhere' }, { now, id: 'two' })];
  assert.deepEqual(
    todo.filterTasks(tasks, { view: 'list:home' }).map(task => task.id),
    ['one']
  );
  assert.equal(todo.filterTasks(tasks, { view: 'tasks' }).length, 2);
});

test('lists can be added, renamed and deleted, and a deleted list keeps its tasks', () => {
  let lists = todo.addList([], 'Shopping', { id: 'shop' });
  assert.throws(() => todo.addList(lists, 'shopping'), /already/i);
  lists = todo.renameList(lists, 'shop', 'Errands');
  assert.deepEqual(lists, [{ id: 'shop', name: 'Errands' }]);
  const after = todo.deleteList(lists, [make({ listId: 'shop' })], 'shop');
  assert.deepEqual(after.lists, []);
  assert.equal(after.tasks.length, 1);
  assert.equal(after.tasks[0].listId, null);
});
