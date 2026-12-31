'use strict';

// Reminders while the window is closed. A person turns this on. The program then stays in the notification area,
// starts with the computer, and looks at a small list on this device. Nothing is sent anywhere.
const fs = require('node:fs');
const path = require('node:path');

const MOST = 2000;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const ENTRY_NAME = 'org.brightdesk.todo.desktop';

const two = value => String(value).padStart(2, '0');
const localStamp = date => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;

// The file that Linux desktops read when a person signs in. The path is quoted the way their standard asks for.
function autostartEntry(program) {
  const quoted = program.replace(/([\\"`$])/g, '\\\\$1').replaceAll('%', '%%');
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Brightdesk To Do',
    'Comment=Reminders for your tasks',
    `Exec="${quoted}" --background`,
    'Terminal=false',
    'X-GNOME-Autostart-enabled=true',
    ''
  ].join('\n');
}

function createBackgroundReminders({
  electron,
  platform = process.platform,
  program = process.env.APPIMAGE || process.execPath,
  icon,
  hasWindow,
  openWindow,
  clock = () => localStamp(new Date())
}) {
  const { app, Menu, Notification, Tray } = electron;
  const file = path.join(app.getPath('userData'), 'reminders.json');
  let tray = null;
  let timer = null;
  // Notifications have to be held on to, or a click on them can be lost.
  const open = new Set();
  let kept = read();

  function read() {
    const empty = { on: false, items: [], shown: [] };
    try {
      const { on, items, shown } = JSON.parse(fs.readFileSync(file, 'utf8'));
      return {
        on: on === true,
        items: Array.isArray(items) ? items : [],
        shown: Array.isArray(shown) ? shown : []
      };
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('The reminders could not be read. Starting a new list.', error);
      return empty;
    }
  }
  function write(next) {
    kept = next;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify({ version: 1, ...kept })}\n`, { mode: 0o600 });
    fs.renameSync(temporary, file);
  }

  function startWithComputer(on) {
    // A copy that is not installed must not add itself to the computer.
    if (!app.isPackaged) return;
    if (platform !== 'linux') {
      app.setLoginItemSettings({ openAtLogin: on, args: ['--background'] });
      return;
    }
    const entry = path.join(app.getPath('appData'), 'autostart', ENTRY_NAME);
    if (!on) {
      fs.rmSync(entry, { force: true });
      return;
    }
    fs.mkdirSync(path.dirname(entry), { recursive: true });
    fs.writeFileSync(entry, autostartEntry(program));
  }

  function showTray() {
    if (tray || !kept.on) return;
    try {
      tray = new Tray(icon);
    } catch (error) {
      // Some Linux desktops have no notification area. Opening the program again still shows its window.
      console.warn('The notification area is not available.', error);
      return;
    }
    tray.setToolTip('Brightdesk To Do: reminders are on');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open Brightdesk To Do', click: () => openWindow(null) },
        { type: 'separator' },
        {
          label: 'Quit and stop reminders until it is opened again',
          click: () => app.quit()
        }
      ])
    );
    tray.on('click', () => openWindow(null));
  }
  function hideTray() {
    tray?.destroy();
    tray = null;
  }

  function check() {
    // The open window shows its own reminders.
    if (!kept.on || hasWindow()) return;
    const now = clock();
    const due = kept.items.filter(item => item.remindAt <= now);
    if (!due.length) return;
    write({
      ...kept,
      items: kept.items.filter(item => item.remindAt > now),
      shown: [...kept.shown, ...due.map(({ id, remindAt }) => ({ id, remindAt }))].slice(-MOST)
    });
    if (!Notification.isSupported()) return;
    for (const item of due) {
      const note = new Notification({
        title: 'Brightdesk To Do reminder',
        body: item.title,
        icon
      });
      const done = () => open.delete(note);
      note.on('click', () => {
        done();
        openWindow(item.id);
      });
      note.on('close', done);
      open.add(note);
      note.show();
    }
  }

  return {
    isOn: () => kept.on,
    // Whether the program goes on after its window is closed.
    staysOpen: () => kept.on,
    turn(on) {
      startWithComputer(on === true);
      write({ ...kept, on: on === true });
      if (kept.on) showTray();
      else hideTray();
    },
    keep(items) {
      const isRight = item => typeof item?.id === 'string' && typeof item.title === 'string' && TIME.test(item.remindAt);
      if (!Array.isArray(items) || items.length > MOST || !items.every(isRight)) throw new Error('These reminders could not be kept.');
      const next = items.map(({ id, title, remindAt }) => ({
        id,
        title: title.slice(0, 240),
        remindAt
      }));
      if (JSON.stringify(next) !== JSON.stringify(kept.items)) write({ ...kept, items: next });
    },
    // What was shown while the window was closed, so the window does not show it again.
    takeShown() {
      const { shown } = kept;
      if (shown.length) write({ ...kept, shown: [] });
      return shown;
    },
    check,
    start() {
      showTray();
      timer ||= setInterval(check, 15000);
      check();
    },
    stop() {
      clearInterval(timer);
      timer = null;
      hideTray();
    }
  };
}

module.exports = { autostartEntry, createBackgroundReminders, localStamp };
