'use strict';

// The installed acceptance check (scripts/verify-installed-acceptance.js) is only as good as its stand-in internet
// and the product rules it leans on. These checks prove the stand-in keeps what each request carried, that customer
// words are found in it, and that the To Do rules the check relies on behave as it expects.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const { standInInternet } = require('../scripts/verify-offline-work.js');
const { findWords, linuxStartEntry, marker } = require('../scripts/verify-installed-acceptance.js');
const { understand } = require('../src/todo-dates.js');
const { createBackgroundReminders } = require('../src/background-reminders.js');

function send(port, ...parts) {
  return new Promise(resolve => {
    const socket = net.connect(port, '127.0.0.1', async () => {
      for (const part of parts) {
        socket.write(part);
        await new Promise(done => setTimeout(done, 100));
      }
    });
    socket.on('data', () => {});
    socket.on('error', () => {});
    socket.on('close', resolve);
    setTimeout(() => socket.destroy(), 1500);
  });
}

test('customer words in an address, a header or the start of a secure connection are found', async () => {
  const internet = await standInInternet();
  try {
    const word = 'BDTtestmarker';
    await send(internet.port, `GET http://example.invalid/search?q=${encodeURIComponent(`Pay invoice ${word}`)} HTTP/1.1\r\nHost: example.invalid\r\n\r\n`);
    await send(internet.port, `POST http://example.invalid/ HTTP/1.1\r\nX-Task: ${word}\r\n\r\n`);
    internet.connected = true;
    // A secure connection begins with a greeting that names the server; a leaking product could hide words there.
    await send(internet.port, 'CONNECT telemetry.invalid:443 HTTP/1.1\r\n\r\n', Buffer.concat([Buffer.from([0x16, 0x03, 0x01]), Buffer.from(`${word}.telemetry.invalid`)]));
    await send(internet.port, 'CONNECT github.com:443 HTTP/1.1\r\n\r\n', Buffer.from([0x16, 0x03, 0x01, 0x00, 0x05]));

    assert.deepEqual(internet.asked, ['http://example.invalid/search?q=Pay%20invoice%20BDTtestmarker', 'http://example.invalid/', 'telemetry.invalid:443', 'github.com:443']);
    const found = findWords(internet.carried, [word, `Pay invoice ${word}`]);
    assert.deepEqual(
      [...new Set(found.map(item => item.target))],
      ['http://example.invalid/search?q=Pay%20invoice%20BDTtestmarker', 'http://example.invalid/', 'telemetry.invalid:443']
    );
    assert.equal(found.some(item => item.target === 'github.com:443'), false);
  } finally {
    internet.close();
  }
});

test('a request without customer words passes', () => {
  assert.deepEqual(findWords([{ target: 'github.com:443', bytes: Buffer.from('CONNECT github.com:443 HTTP/1.1\r\n\r\n') }], ['BDTtestmarker', '/tmp/brightdesk-accept-BDTtestmarker']), []);
});

// The check types "Pay invoice <marker> tomorrow" into the Add a task box and expects To Do to give the task
// tomorrow's due date by itself. The random marker must never be read as a date, a time or a repeat.
test('the marker words are never read as a date, and "tomorrow" gives tomorrow as the due date', () => {
  for (let i = 0; i < 500; i += 1) {
    const word = marker();
    assert.match(word, /^BDT[0-9a-f]{10}$/);
    assert.deepEqual(understand(`Water plants ${word}`, { today: '2026-12-25', time: '10:00' }).words, [], word);
  }
  const read = understand('Pay invoice BDT0a1b2c3d4e tomorrow', { today: '2026-12-31', time: '10:00' });
  assert.equal(read.dueDate, '2027-01-01');
  assert.equal(read.title, 'Pay invoice BDT0a1b2c3d4e');
});

// The OF-005 case leaves a half-written reminder file beside the complete one, as the writer does when it is stopped
// before its rename, and later damages the complete file itself. These are the rules it expects.
function reminders(folder, now = '2030-01-01T09:00') {
  const electron = {
    app: { getPath: () => folder, isPackaged: false },
    Menu: { buildFromTemplate: () => ({}) },
    Notification: { isSupported: () => false },
    Tray: class {
      setToolTip() {}
      setContextMenu() {}
      on() {}
      destroy() {}
    }
  };
  return createBackgroundReminders({ electron, platform: 'linux', icon: 'icon.png', hasWindow: () => false, openWindow: () => {}, clock: () => now });
}

test('a reminder file stopped half way is ignored, and a damaged one is rebuilt from the tasks', t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'brightdesk-reminders-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const item = { id: crypto.randomUUID(), title: 'Pay invoice BDTtestmarker', remindAt: '2029-12-31T09:00' };
  const file = path.join(folder, 'reminders.json');
  fs.writeFileSync(file, JSON.stringify({ version: 1, on: true, items: [item], shown: [] }));
  const whole = JSON.stringify({ version: 1, on: true, items: [item, { ...item, id: 'half' }], shown: [] });
  fs.writeFileSync(`${file}.4242.tmp`, whole.slice(0, Math.floor(whole.length / 2)));

  const first = reminders(folder);
  assert.equal(first.isOn(), true);
  first.check();
  assert.deepEqual(first.takeShown(), [{ id: item.id, remindAt: item.remindAt }]);

  fs.writeFileSync(file, fs.readFileSync(file).subarray(0, 10));
  const second = reminders(folder);
  assert.equal(second.isOn(), false);
  second.keep([item]);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).items, [item]);
});

// The check looks for the sign-in entry where an installed To Do on Linux writes it, and makes sure turning reminders
// off takes it away again, so the test computer is left as it was.
test('the sign-in entry the check looks for is the one an installed To Do writes on Linux, and turning off removes it', t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'brightdesk-start-entry-'));
  const before = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(folder, 'config');
  t.after(() => {
    if (before === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = before;
    fs.rmSync(folder, { recursive: true, force: true });
  });
  const entry = linuxStartEntry();
  assert.equal(entry, path.join(folder, 'config', 'autostart', 'org.brightdesk.todo.desktop'));
  const electron = {
    // Electron's appData on Linux is XDG_CONFIG_HOME.
    app: { getPath: name => (name === 'appData' ? process.env.XDG_CONFIG_HOME : path.join(folder, 'profile')), isPackaged: true },
    Menu: { buildFromTemplate: () => ({}) },
    Notification: { isSupported: () => false },
    Tray: class {
      setToolTip() {}
      setContextMenu() {}
      on() {}
      destroy() {}
    }
  };
  const kept = createBackgroundReminders({ electron, platform: 'linux', program: '/opt/Brightdesk To Do/to-do', icon: 'icon.png', hasWindow: () => false, openWindow: () => {} });
  kept.turn(true);
  assert.match(fs.readFileSync(entry, 'utf8'), /--background/);
  kept.turn(false);
  assert.equal(fs.existsSync(entry), false);
});
