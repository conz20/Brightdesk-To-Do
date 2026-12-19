'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBackgroundReminders, localStamp, autostartEntry } = require('../src/background-reminders.js');
const service = require('../src/todo-service.js');

// A small stand-in for the desktop: it remembers what was shown and what was asked of the computer.
function desktop(platform = 'win32') {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'brightdesk-reminders-'));
  const seen = { notes: [], login: [], trays: 0, opened: [], quits: 0 };
  let now = '2026-12-20T09:00';
  let hasWindow = true;
  class Notification {
    constructor(options) {
      this.options = options;
      this.actions = {};
    }
    on(name, action) {
      this.actions[name] = action;
    }
    show() {
      seen.notes.push(this);
    }
    static isSupported() {
      return true;
    }
  }
  class Tray {
    constructor() {
      seen.trays += 1;
    }
    setToolTip() {}
    setContextMenu() {}
    on() {}
    destroy() {
      seen.trays -= 1;
    }
  }
  const app = {
    isPackaged: true,
    getPath: name => path.join(folder, name),
    setLoginItemSettings: settings => seen.login.push(settings),
    quit: () => (seen.quits += 1)
  };
  const make = () =>
    createBackgroundReminders({
      electron: {
        app,
        Notification,
        Tray,
        Menu: { buildFromTemplate: items => items }
      },
      platform,
      program: '/opt/Brightdesk To Do/to-do',
      icon: 'icon.png',
      hasWindow: () => hasWindow,
      openWindow: id => seen.opened.push(id),
      clock: () => now
    });
  return {
    folder,
    seen,
    make,
    setNow: value => (now = value),
    closeWindow: () => (hasWindow = false),
    openWindow: () => (hasWindow = true)
  };
}
const tasks = [
  { id: 'a', title: 'Water the garden', remindAt: '2026-12-20T09:30' },
  { id: 'b', title: 'Post the parcel', remindAt: '2026-12-21T08:00' }
];

test('it is off until a person turns it on, and then starts with the computer', () => {
  const place = desktop();
  const reminders = place.make();
  assert.equal(reminders.isOn(), false);
  assert.equal(reminders.staysOpen(), false);
  reminders.turn(true);
  assert.deepEqual(place.seen.login, [{ openAtLogin: true, args: ['--background'] }]);
  assert.equal(place.make().isOn(), true, 'the choice is kept');
  reminders.turn(false);
  assert.equal(place.seen.login.at(-1).openAtLogin, false);
});

test('a reminder comes once at its time while the window is closed, and opens its task', () => {
  const place = desktop();
  const reminders = place.make();
  reminders.turn(true);
  reminders.keep(tasks);
  place.closeWindow();
  reminders.check();
  assert.equal(place.seen.notes.length, 0);
  place.setNow('2026-12-20T09:30');
  reminders.check();
  reminders.check();
  assert.deepEqual(
    place.seen.notes.map(note => note.options.body),
    ['Water the garden']
  );
  place.seen.notes[0].actions.click();
  assert.deepEqual(place.seen.opened, ['a']);
  assert.deepEqual(reminders.takeShown(), [{ id: 'a', remindAt: '2026-12-20T09:30' }]);
  assert.deepEqual(reminders.takeShown(), []);
});

test('the open window shows its own reminders, so nothing comes twice', () => {
  const place = desktop();
  const reminders = place.make();
  reminders.turn(true);
  reminders.keep(tasks);
  place.setNow('2026-12-20T10:00');
  reminders.check();
  assert.equal(place.seen.notes.length, 0);
});

test('a reminder missed while the computer was off comes after the next start', () => {
  const place = desktop();
  const before = place.make();
  before.turn(true);
  before.keep(tasks);
  place.closeWindow();
  place.setNow('2026-12-22T07:00');
  place.make().check();
  assert.deepEqual(
    place.seen.notes.map(note => note.options.body),
    ['Water the garden', 'Post the parcel']
  );
});

test('when it is off, closing the window ends the program and nothing is shown', () => {
  const place = desktop();
  const reminders = place.make();
  reminders.keep(tasks);
  place.closeWindow();
  place.setNow('2026-12-22T07:00');
  reminders.check();
  assert.equal(place.seen.notes.length, 0);
  assert.equal(reminders.staysOpen(), false);
});

test('a damaged file does not stop the program', () => {
  const place = desktop();
  fs.mkdirSync(path.join(place.folder, 'userData'), { recursive: true });
  fs.writeFileSync(path.join(place.folder, 'userData', 'reminders.json'), '{ not json');
  const reminders = place.make();
  assert.equal(reminders.isOn(), false);
  reminders.turn(true);
  assert.equal(place.make().isOn(), true);
});

test('only well-formed reminders are kept, and only what a reminder needs', () => {
  const place = desktop();
  const reminders = place.make();
  reminders.turn(true);
  assert.throws(() => reminders.keep([{ id: 'x', title: 'No time' }]), /reminder/i);
  reminders.keep([{ ...tasks[0], notes: 'Private note' }]);
  const kept = fs.readFileSync(path.join(place.folder, 'userData', 'reminders.json'), 'utf8');
  assert.ok(!kept.includes('Private note'));
});

test('on Linux it starts with the computer through the usual autostart file', () => {
  const place = desktop('linux');
  const reminders = place.make();
  const file = path.join(place.folder, 'appData', 'autostart', 'org.brightdesk.todo.desktop');
  reminders.turn(true);
  assert.equal(fs.readFileSync(file, 'utf8'), autostartEntry('/opt/Brightdesk To Do/to-do'));
  assert.match(autostartEntry('/opt/a "b" $c/to-do'), /^Exec="\/opt\/a \\\\"b\\\\" \\\\\$c\/to-do" --background$/m);
  reminders.turn(false);
  assert.equal(fs.existsSync(file), false);
});

test('times are written the way the tasks write them', () => {
  assert.equal(localStamp(new Date(2026, 0, 5, 7, 4)), '2026-01-05T07:04');
});

test('files belong to a task, stay with it, and are found again', () => {
  let task = service.createTask({ title: 'Plan' }, { id: 't' });
  task = service.addFiles(task, [{ id: 'f', name: 'map.png', size: 5, type: 'image/png' }]);
  task = service.updateTask(task, { title: 'New plan' });
  assert.deepEqual(service.filesIn([task]), ['f']);
  assert.deepEqual(service.removeFile(task, 'f').files, []);
  assert.deepEqual(service.filesIn([service.createTask({ title: 'Old' })]), []);
});

test('the next task of a repeating one keeps its files', () => {
  const task = service.addFiles(service.createTask({ title: 'Report', dueDate: '2026-12-18', repeat: 'weekly' }, { id: 't' }), [
    { id: 'f', name: 'form.pdf', size: 5, type: '' }
  ]);
  const all = service.completeInList([task], 't', true, {
    today: '2026-12-18'
  });
  assert.deepEqual(all[1].files, task.files);
});
