'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { BUILTIN_LANGUAGES, TODO_TRANSLATION_KEYS, validateWindowWords } = require('../src/language-service');

const src = path.join(__dirname, '..', 'src');
// Windows checkouts can end lines with \r\n; the checks below look for \n.
const read = (...parts) => fs.readFileSync(path.join(src, ...parts), 'utf8').replace(/\r\n/g, '\n');
const wordsOf = code => validateWindowWords(JSON.parse(read('window-words', `${code}.json`)));
const translated = BUILTIN_LANGUAGES.filter(language => language.code !== 'en-AU');
const blanks = text => [...text.matchAll(/\{\w+\}/g)].map(match => match[0]).sort();

function translatorFor(code) {
  const window = {};
  vm.runInNewContext(read('window-words.js'), { window, document: {}, WeakMap, Set });
  return window.BrightdeskWindowWords.makeTranslator(wordsOf(code));
}

test('every language has every word of the window, with the same blanks', () => {
  const expected = Object.keys(wordsOf('fr-FR')).sort();
  assert.ok(expected.length > 200);
  for (const { code } of translated) {
    const words = wordsOf(code);
    assert.deepEqual(Object.keys(words).sort(), expected, code);
    for (const [english, shown] of Object.entries(words)) assert.deepEqual(blanks(shown), blanks(english), `${code}: ${english}`);
  }
  assert.deepEqual(fs.readdirSync(path.join(src, 'window-words')).sort(), translated.map(language => language.file).sort());
});

test('the newer languages have every word of the language page', () => {
  for (const { code, file } of translated) {
    const { translations, direction } = JSON.parse(read('languages', file));
    // To Do shows the English word, translated by the window, for the two the first languages lack.
    if (!['fr-FR', 'de-DE', 'es-ES'].includes(code)) assert.deepEqual(TODO_TRANSLATION_KEYS.filter(key => !translations[key]?.trim()), [], code);
    assert.equal(direction, ['ar-SA', 'ur-PK', 'fa-IR', 'he-IL'].includes(code) ? 'rtl' : 'ltr');
  }
});

test('numbers and shortcuts are kept when a word is translated', () => {
  const say = translatorFor('de-DE');
  assert.equal(say('Add a task'), 'Aufgabe hinzufügen');
  assert.equal(say('3 of 5'), '3 von 5');
  assert.equal(say('Add to My Day: Buy bread'), 'Zu „Mein Tag“ hinzufügen: Buy bread');
  assert.equal(say('Complete: Buy bread'), 'Erledigen: Buy bread');
  assert.equal(say('New list (Ctrl+L)'), 'Neue Liste (Ctrl+L)');
});

test('messages are translated, and names in them stay as they were written', () => {
  const say = translatorFor('de-DE');
  assert.equal(say('Groceries was copied'), 'Groceries wurde kopiert');
  assert.equal(say('This could not be changed: disk full'), 'Das konnte nicht geändert werden: disk full');
  assert.equal(say('Nothing to undo'), 'Nichts rückgängig zu machen');
  assert.equal(say('Brightdesk 0.2.0 is available. Download the update when you are ready.'), 'Brightdesk 0.2.0 ist verfügbar. Laden Sie das Update herunter, wann es Ihnen passt.');
});

test('the computer’s own small windows ask in the chosen language', () => {
  const asked = [];
  const window = { confirm: message => { asked.push(message); return true; } };
  const document = { querySelectorAll: () => [], body: {} };
  class MutationObserver { observe() {} disconnect() {} }
  vm.runInNewContext(read('window-words.js'), { window, document, WeakMap, Set, MutationObserver });
  const question = 'Delete 3 tasks?';
  assert.equal(window.confirm(question), true);
  window.BrightdeskWindowWords.setWords(wordsOf('ja-JP'));
  window.confirm(question);
  window.BrightdeskWindowWords.setWords({});
  window.confirm(question);
  assert.deepEqual(asked, [question, '3 件のタスクを削除しますか？', question]);
});

test('words that are not from the window stay as they are', () => {
  const say = translatorFor('de-DE');
  for (const own of ['Holiday plans', 'Table of the week', 'constructor', 'toString']) assert.equal(say(own), own);
});

test('tasks, steps and list names are never translated, except in the toolbar', () => {
  assert.match(read('window-words.js'), /if \(ownWords\.has\(node\.data\.trim\(\)\) && !parent\.closest\('#ribbon-tabs, #toolbar'\)\) return;/);
  assert.match(read('app.js'), /english\[key\]\]\)\), wordsInToDo\);/);
  assert.match(read('frame', 'frame-window.js'), /if \(own\) item\.dataset\.ownWords = '';/);
});

test('every typed word of the lists and their tasks is counted as somebody\'s own', () => {
  const source = read('app.js');
  const body = source.slice(source.indexOf('function wordsInToDo() {'), source.indexOf('\n}\n', source.indexOf('function wordsInToDo() {')) + 3);
  const doc = {
    lists: [{ id: 'l1', name: 'Planned', icon: 'list', groupId: 'g1' }],
    listGroups: [{ id: 'g1', name: 'Sort' }],
    tasks: [{ id: 't1', listId: 'l1', title: 'Tasks', note: 'Repeat', repeat: 'daily', priority: 'high', steps: [{ id: 's1', title: 'Never', done: false }] }],
    categories: [{ id: 'c1', name: 'Importance', colour: 'blue' }],
  };
  const found = vm.runInNewContext(`${body}; wordsInToDo()`, { activeDoc: () => doc, Set });
  for (const word of ['Planned', 'Sort', 'Tasks', 'Repeat', 'Never', 'Importance']) assert.ok(found.has(word), word);
  for (const word of ['l1', 'g1', 't1', 's1', 'c1', 'daily', 'high', 'blue', 'list']) assert.ok(!found.has(word), word);
});

test('a task named like a window word keeps its name after the colon', () => {
  assert.match(read('window-words.js'), /\$\{known\(pair\[0\]\)\}: \$\{ownWords\.has\(pair\[1\]\) \? pair\[1\] : translate\(pair\[1\]\)\}/);
});

test('the box of a task names the task after a colon, so the verb can be translated', () => {
  assert.match(read('app.js'), /`Restore: \$\{task\.title\}` : `Complete: \$\{task\.title\}`/);
});

test('shortcuts do not depend on the language that is shown', () => {
  assert.match(read('frame', 'shortcuts.js'), /const captionOf = button => englishOf\(/);
});

test('a button that the window translated keeps its own English name', () => {
  const window = {};
  const listeners = {};
  const text = { nodeType: 3, data: 'Data', parentElement: null };
  const button = { nodeType: 1, tagName: 'BUTTON', closest: () => null, matches: () => false, hasAttribute: () => false, getAttribute: () => null, get textContent() { return text.data; } };
  text.parentElement = button;
  const walker = () => { const nodes = [text]; return { nextNode() { this.currentNode = nodes.shift(); return Boolean(this.currentNode); } }; };
  const document = { body: {}, createTreeWalker: walker, querySelectorAll: selector => (selector === '#ribbon-tabs' ? [button] : []) };
  class MutationObserver { observe() { listeners.on = true; } disconnect() {} }
  vm.runInNewContext(read('window-words.js'), { window, document, MutationObserver, Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 }, NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4 } });
  // 'Data' is the Italian word for Date, and also the English name of this tab.
  window.BrightdeskWindowWords.setWords({ ...wordsOf('it-IT'), Data: 'Dati' }, { Data: 'Date' });
  assert.equal(text.data, 'Dati');
  assert.equal(window.BrightdeskWindowWords.nameOf(button), 'Data');
});


test('the words of the Home page and its start-up setting are translated', () => {
  const say = translatorFor('de-DE');
  assert.equal(say('Start from nothing'), 'Bei null anfangen');
  assert.equal(say('Start up'), 'Start');
  assert.equal(say('Show the Home page when Brightdesk To Do starts'), 'Beim Start von Brightdesk To Do die Startseite zeigen');
});

test('every tip written in the To Do window has a word in every language', () => {
  assert.equal(translatorFor('de-DE')('Delete this category'), 'Diese Kategorie löschen');
  // Ready-made content and stored names are not window words.
  const otherFiles = new Set([]);
  const notWords = new Set([]);
  const tips = new Set();
  for (const file of fs.readdirSync(src).filter(name => /^todo-/.test(name) && name.endsWith('.js') && !otherFiles.has(name))) {
    for (const match of read(file).matchAll(/\b(?:hint|title|tip):\s*'((?:[^'\\]|\\.)+)'/g)) {
      const text = match[1].replace(/\\'/g, "'").replace(/ \((?:Ctrl|Alt|Shift|F\d)[^)]*\)$/, '');
      if (/[a-z]/.test(text) && !notWords.has(text)) tips.add(text);
    }
  }
  assert.ok(tips.size > 5, `only ${tips.size} tips found`);
  for (const { code } of translated) {
    const words = wordsOf(code);
    assert.deepEqual([...tips].filter(tip => !Object.hasOwn(words, tip)), [], code);
  }
});

test('the start page and every template are shown in every language', () => {
  const { items } = require('../src/todo-templates.js');
  const shown = ['Start new', 'Start from nothing', 'Templates', 'More templates', 'Search for templates', 'What is inside', 'Create'];
  for (const item of items) shown.push(item.name, item.group, item.about, ...(item.inside || []));
  assert.ok(items.length > 5, `only ${items.length} templates`);
  for (const language of translated) {
    const words = wordsOf(language.code);
    for (const english of shown) if (english) assert.ok(words[english], `${language.code}: no word for ${english}`);
  }
  assert.equal(translatorFor('de-DE')('Camping weekend'), 'Campingwochenende');
});
