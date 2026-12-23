// What can be printed, and what then lands on the paper. The Print page itself is tested in Brightdesk-Printing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { create } = require('../src/todo-print.js');

const make = (tag, { text, ...more } = {}, children = []) => ({ tag, text, style: {}, children, ...more });
const cells = [];
const printTable = (headings, rows) => ({ tag: 'table', headings, rows, style: {}, querySelectorAll: () => cells });
const ids = printing => printing.scopes().map(scope => scope.id);
const texts = parts => parts.filter(part => part.text).map(part => part.text);

test('every choice has a word in every language', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/todo-print.js'), 'utf8');
  const shown = [...source.matchAll(/\b(?:caption|note): '((?:[^'\\]|\\.)+)'/g)].map(match => match[1]);
  assert.ok(shown.length >= 3);
  const folder = path.join(__dirname, '../src/window-words');
  for (const file of fs.readdirSync(folder)) {
    const words = JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'));
    for (const english of shown) assert.ok(words[english], `${file}: ${english}`);
  }
});

const tasks = [
  { id: '1', title: 'Milk', listId: 'shop', steps: [{ text: 'Oat', done: true }], notes: 'Two' },
  { id: '2', title: 'Call', listId: '', completed: true },
  { id: '3', title: 'Lost', listId: 'gone' }
];
const start = (opened = null) =>
  create({
    make,
    title: () => 'Shopping',
    shown: () => tasks.slice(0, 1),
    all: () => tasks,
    lists: () => [
      { id: 'shop', name: 'Shopping' },
      { id: 'none', name: 'Empty' }
    ],
    opened: () => opened,
    line: task => `${task.completed ? '☑' : '☐'} ${task.title}`
  });

test('the open task is only offered while one is open', () => {
  assert.deepEqual(ids(start()), ['shown', 'all']);
  assert.deepEqual(ids(start(tasks[0])), ['shown', 'all', 'task']);
});

test('the view, everything and one task are different papers', () => {
  const printing = start(tasks[0]);
  assert.deepEqual(texts(printing.printed()), ['Shopping', '☐ Milk\n     ☑ Oat\nTwo']);
  printing.choose('all');
  // Finished tasks, and tasks of a list that is gone, are there too. An empty list is not.
  assert.deepEqual(texts(printing.printed()), ['To Do', 'Tasks', '☑ Call', '☐ Lost', 'Shopping', '☐ Milk\n     ☑ Oat\nTwo']);
  printing.choose('task');
  assert.equal(printing.printed()[0].text, 'Milk');
});
