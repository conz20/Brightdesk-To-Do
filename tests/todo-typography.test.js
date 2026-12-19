'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const todoService = require('../src/todo-service');
const typography = require('../src/todo-typography');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('allows approved bundled families and the five Aptos system-only names', () => {
  for (const family of typography.FONT_FAMILIES) {
    assert.equal(typography.normalizeFontFamily(family), family);
  }
  for (const family of ['Aptos', 'Aptos Display', 'Aptos Mono', 'Aptos Narrow', 'Aptos Serif']) {
    assert.equal(typography.fontFamilyLabel(family), family + ' (local system only)');
  }
});

test('accepts any font on the computer or in the Brightdesk font list, in any language', () => {
  for (const family of ['Calibri', 'Noto Sans JP', 'Khmer Busra', 'M PLUS 1p', 'メイリオ']) assert.equal(typography.normalizeFontFamily(family), family);
});

test('rejects unsafe CSS family values', () => {
  for (const value of ['Inter"; color: red', 'url(javascript:alert(1))', 'Inter; background:url(x)', '', null, 42]) {
    assert.equal(typography.normalizeFontFamily(value), null);
    assert.equal(typography.fontFamilyLabel(value), '');
  }
});

test('uses local Inter and system fallbacks when the requested family is unavailable', () => {
  assert.equal(typography.fontFamilyStack('Aptos Display'), '"Aptos Display", "Inter", system-ui, sans-serif');
  assert.equal(typography.fontFamilyStack('Inter"; color: red'), '"Inter", system-ui, sans-serif');
  assert.equal(typography.fontFamilyStack(null), '"Inter", system-ui, sans-serif');
});

test('saves workspace typography without changing task records', () => {
  const task = todoService.createTask({ title: 'Prepare release', notes: 'Check installers' }, {
    now: new Date('2026-12-14T00:00:00.000Z'),
    id: 'task-1'
  });
  const source = { title: 'My tasks', tasks: [task] };
  const updated = typography.setTodoFontFamily(source, 'Aptos');
  assert.equal(typography.getTodoFontFamily(updated), 'Aptos');
  assert.deepEqual(updated.tasks, source.tasks);
  assert.equal(source.fontFamily, undefined);
  assert.equal(JSON.parse(JSON.stringify(updated)).fontFamily, 'Aptos');
});

test('clears invalid or empty font selections back to the theme default', () => {
  assert.equal(typography.getTodoFontFamily({ fontFamily: 'Aptos Serif' }), 'Aptos Serif');
  assert.equal(typography.getTodoFontFamily({ fontFamily: 'url(javascript:alert(1))' }), null);
  assert.equal(typography.getTodoFontFamily({ fontFamily: '' }), null);
  assert.equal(typography.getTodoFontFamily(null), null);
});

test('To Do loads the local typography helper before app.js and applies the saved choice', () => {
  const html = read('src/index.html');
  const app = read('src/app.js');
  const css = read('src/styles.css');
  assert.ok(html.indexOf('todo-typography.js') >= 0);
  assert.ok(html.indexOf('todo-typography.js') < html.indexOf('app.js'));
  assert.ok(html.includes('id="todo-font-family"'));
  assert.ok(app.includes('todoTypography.setTodoFontFamily('));
  assert.ok(app.includes('BrightdeskDocumentText.paint('));
  assert.match(css, /\.todo-font-setting/);
});

test('To Do README describes the local-system Aptos licence boundary', () => {
  const readme = read('README.md');
  assert.match(readme, /font family .* task workspace/i);
  assert.match(readme, /local system only/i);
  assert.match(readme, /not copied, redistributed or embedded/i);
});
