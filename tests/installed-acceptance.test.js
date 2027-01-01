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
const { findWords, marker } = require('../scripts/verify-installed-acceptance.js');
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
// The check sends these helpers to the program's main process as text, so they must work on their own there.
// What they make belongs to that other context, so it is compared as plain values.
const vm = require("node:vm");
const { EventEmitter } = require("node:events");
const {
  answerSaveWindows,
  restoreSaveWindows,
} = require("../scripts/verify-installed-acceptance.js");

const plain = (value) => JSON.parse(JSON.stringify(value));
function inFreshMainProcess() {
  const defaultSession = new EventEmitter();
  const electron = { session: { defaultSession } };
  const context = vm.createContext({});
  const run = (helper, value) =>
    vm.runInContext(`(${helper})`, context)(electron, value);
  return {
    defaultSession,
    run,
    asked: () =>
      plain(
        vm.runInContext("globalThis.brightdeskTestDownloads.asked", context),
      ),
  };
}
// A download as Electron gives it to 'will-download': it asks for the Save window unless its place is set first.
function download(name, type = "text/csv") {
  const item = new EventEmitter();
  item.getFilename = () => name;
  item.getMimeType = () => type;
  item.setSavePath = (file) => {
    item.savePath = file;
  };
  item.cancel = () => {
    item.cancelled = true;
    item.emit("done", {}, "cancelled");
  };
  return item;
}

test("a download is given the chosen file instead of the Save window, and how it ended is noted", () => {
  const main = inFreshMainProcess();
  assert.equal(main.run(answerSaveWindows, { save: ["/work/Plan.csv"] }), true);
  const item = download("Plan BDP1.csv");
  main.defaultSession.emit("will-download", {}, item);
  assert.equal(item.savePath, "/work/Plan.csv");
  assert.deepEqual(main.asked(), [
    {
      suggested: "Plan BDP1.csv",
      type: "text/csv",
      answered: "/work/Plan.csv",
      state: "progressing",
    },
  ]);
  item.emit("done", {}, "completed");
  assert.equal(main.asked()[0].state, "completed");
});

test("a download nobody expected is cancelled, and a failed one is noted as failed", () => {
  const main = inFreshMainProcess();
  main.run(answerSaveWindows, { save: ["/work/first.csv"] });
  const first = download("first.csv");
  const unexpected = download("picture.png", "image/png");
  main.defaultSession.emit("will-download", {}, first);
  main.defaultSession.emit("will-download", {}, unexpected);
  first.emit("done", {}, "interrupted");
  assert.equal(unexpected.cancelled, true);
  assert.equal(unexpected.savePath, undefined);
  assert.deepEqual(
    main.asked().map((item) => [item.suggested, item.answered, item.state]),
    [
      ["first.csv", "/work/first.csv", "interrupted"],
      ["picture.png", null, "cancelled"],
    ],
  );
});

test("answering again starts a new list with one listener, and downloads get their own Save window back afterwards", () => {
  const main = inFreshMainProcess();
  main.run(answerSaveWindows, { save: ["/work/one.csv"] });
  main.run(answerSaveWindows, { save: ["/work/two.csv"] });
  assert.equal(main.defaultSession.listenerCount("will-download"), 1);
  assert.deepEqual(main.asked(), []);
  const item = download("Plan.csv");
  main.defaultSession.emit("will-download", {}, item);
  assert.equal(item.savePath, "/work/two.csv");
  assert.equal(main.run(restoreSaveWindows), true);
  assert.equal(main.defaultSession.listenerCount("will-download"), 0);
  assert.equal(main.run(restoreSaveWindows), false);
});

test("putting the Save window back without having answered it changes nothing", () => {
  const main = inFreshMainProcess();
  assert.equal(main.run(restoreSaveWindows), false);
  assert.equal(main.defaultSession.listenerCount("will-download"), 0);
});
// The Open window is answered the same way, inside the main process, with the files the check chose.
const {
  answerOpenWindows,
  restoreOpenWindows,
} = require("../scripts/verify-installed-acceptance.js");

function freshMainWithOpenWindow() {
  const calls = [];
  const own = async (...given) => {
    calls.push(given);
    return { canceled: true, filePaths: [] };
  };
  const electron = { dialog: { showOpenDialog: own } };
  const context = vm.createContext({});
  const run = (helper, value) =>
    vm.runInContext(`(${helper})`, context)(electron, value);
  return {
    electron,
    own,
    calls,
    run,
    asked: () =>
      plain(vm.runInContext("globalThis.brightdeskTestOpen.asked", context)),
  };
}

test("the Open window is answered with the chosen file, and what To Do asked for is noted", async () => {
  const main = freshMainWithOpenWindow();
  assert.equal(
    main.run(answerOpenWindows, { open: ["/work/Template.xlsx"] }),
    true,
  );
  const answer = await main.electron.dialog.showOpenDialog(
    { id: 1 },
    {
      title: "Import a template",
      properties: ["openFile"],
      filters: [{ name: "Templates", extensions: ["xlsx", "xltx"] }],
    },
  );
  assert.deepEqual(plain(answer), {
    canceled: false,
    filePaths: ["/work/Template.xlsx"],
  });
  assert.deepEqual(main.asked(), [
    {
      title: "Import a template",
      extensions: ["xlsx", "xltx"],
      answered: "/work/Template.xlsx",
    },
  ]);
  assert.equal(main.calls.length, 0, "the real Open window never opened");
});

test("an Open window nobody expected is cancelled, also when it is asked for without a parent window", async () => {
  const main = freshMainWithOpenWindow();
  main.run(answerOpenWindows, { open: ["/work/first.xlsx"] });
  await main.electron.dialog.showOpenDialog({ title: "First" });
  const second = await main.electron.dialog.showOpenDialog({ title: "Second" });
  assert.deepEqual(plain(second), { canceled: true, filePaths: [] });
  assert.deepEqual(
    main.asked().map((item) => [item.title, item.answered]),
    [
      ["First", "/work/first.xlsx"],
      ["Second", null],
    ],
  );
});

test("the program's own Open window comes back afterwards, and putting it back without answering changes nothing", () => {
  const main = freshMainWithOpenWindow();
  assert.equal(main.run(restoreOpenWindows), false);
  assert.equal(main.electron.dialog.showOpenDialog, main.own);
  main.run(answerOpenWindows, { open: [] });
  main.run(answerOpenWindows, { open: [] });
  assert.notEqual(main.electron.dialog.showOpenDialog, main.own);
  assert.equal(main.run(restoreOpenWindows), true);
  assert.equal(
    main.electron.dialog.showOpenDialog,
    main.own,
    "answering twice still restores the real one",
  );
});

// Reminders while To Do is closed make it start with the computer. The check keeps that inside the test with the helpers
// below, sent to the main process as text: they must work there on their own, and must put the program's own back.
const {
  keepStartWithComputerHere,
  restoreStartWithComputer,
} = require("../scripts/verify-installed-acceptance.js");

test("starting with the computer is kept inside the test folder and the login-item request is only noted", () => {
  const made = [];
  const ownGetPath = function (name) {
    return `/home/person/${name}`;
  };
  const ownLogin = (settings) => made.push(settings);
  const electron = { app: { getPath: ownGetPath, setLoginItemSettings: ownLogin } };
  const context = vm.createContext({});
  const run = (helper, value) => vm.runInContext(`(${helper})`, context)(electron, value);
  assert.equal(run(keepStartWithComputerHere, "/work/start"), true);
  assert.equal(electron.app.getPath("appData"), "/work/start");
  assert.equal(electron.app.getPath("userData"), "/home/person/userData");
  electron.app.setLoginItemSettings({ openAtLogin: true, args: ["--background"] });
  assert.deepEqual(made, [], "the real login item was not made");
  assert.deepEqual(plain(vm.runInContext("globalThis.brightdeskTestStart.asked", context)), [
    { openAtLogin: true, args: ["--background"] },
  ]);
  // Asking again keeps the program's own to put back.
  run(keepStartWithComputerHere, "/work/again");
  assert.equal(run(restoreStartWithComputer), true);
  assert.equal(electron.app.getPath, ownGetPath);
  assert.equal(electron.app.setLoginItemSettings, ownLogin);
});

test("the check turns on reminders while To Do is closed and no longer lists them as not run", () => {
  const check = fs.readFileSync(path.join(__dirname, "..", "scripts", "verify-installed-acceptance.js"), "utf8");
  assert.match(check, /cases\.check\('OF-003 reminders while closed'/);
  assert.doesNotMatch(check, /id: 'OF-003 reminders while closed'/);
  // The case closes the window, so it must come after every case that uses it and before the sudden stop.
  const at = check.indexOf("cases.check('OF-003 reminders while closed'");
  const stop = check.indexOf("await cutPower(child);", at);
  assert.ok(at > check.indexOf("cases.check('OF-004 template import'"));
  assert.ok(stop > at && !check.slice(at + 1, stop).includes("cases.check("));
});
