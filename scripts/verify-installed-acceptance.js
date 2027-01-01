'use strict';

// Runs the offline acceptance cases of the Brightdesk offline-first test matrix against the INSTALLED Brightdesk
// To Do, the program a customer gets from the installer. The internet is replaced by a stand-in that refuses every
// request (or, once "connected", lets a secure connection begin and then hangs up) and keeps the first bytes of
// each one, so the check can prove which places were asked for and that no customer words went with them.
//
// Cases (see docs/architecture/OFFLINE_FIRST_TEST_EXECUTION_MATRIX.md in Brightdesk-suite):
//   OF-003 a list and tasks, due dates (typed in words and picked), priorities, steps, notes, importance, My Day,
//          completing, deleting, sorting, local search, and a reminder shown by the open window without a server
//   OF-004 a local file attached through the real "Add files" field, and the CSV export made locally; the CSV
//          saved through Share > Save tasks as CSV and the system's Save window, and read back from disk; an Excel
//          template imported through File > New > Import a template and the system's Open window
//   OF-005 a reminder file stopped half way is ignored, and a damaged one is rebuilt from the tasks
//   OF-007 the update check and an optional font download fail cleanly while work carries on and saves
//   OF-008 after reconnecting, the optional action works again and nothing is repeated by itself
//   OF-010 unique marker words in tasks, file names and folders never appear in any request
//   OF-011 bundled fonts, language packs and the speech model work offline; a missing resource only affects itself
//   OF-012 tasks kept under the earlier storage key are read offline and saved in the current one
//
// usage: node scripts/verify-installed-acceptance.js <path to the installed program> [--report=<file>] [--label=<text>]

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { UPDATE_HOSTS, FONT_HOST, Page, until, pause, standInInternet, freePort, start, cutPower, leaveHome } = require('./verify-offline-work.js');

// Answers the system's Save window inside the program's main process, as a person would, with the files this check
// chose. To Do's CSV export hands the file to the window as a download, and a download asks for the Save window
// unless its place is already set, so setting the place answers the window. It runs there through Node's inspector
// (--inspect), so nothing in Brightdesk To Do is changed for the test. Each chosen file answers one download, in
// order; any other download is cancelled. Every download is noted with how it ended, so the check sees what To Do
// really wrote.
function answerSaveWindows(electron, chosen) {
  const downloads = electron.session.defaultSession;
  const store = (globalThis.brightdeskTestDownloads ||= {});
  if (store.listener) downloads.off('will-download', store.listener);
  store.asked = [];
  const queue = [...(chosen?.save || [])];
  store.listener = (event, item) => {
    const file = queue.shift() || null;
    const note = { suggested: String(item.getFilename()), type: String(item.getMimeType()), answered: file, state: 'progressing' };
    store.asked.push(note);
    if (!file) {
      note.state = 'cancelled';
      item.cancel();
      return;
    }
    item.setSavePath(file);
    item.once('done', (done, state) => {
      note.state = state;
    });
  };
  downloads.on('will-download', store.listener);
  return true;
}

// Answers the system's Open window inside the program's main process with the files this check chose, in order;
// any other Open window is cancelled. Every window asked for is noted, so the check sees which windows To Do opened.
function answerOpenWindows(electron, chosen) {
  const { dialog } = electron;
  const store = (globalThis.brightdeskTestOpen ||= { own: dialog.showOpenDialog });
  store.asked = [];
  const queue = [...(chosen?.open || [])];
  dialog.showOpenDialog = async (...given) => {
    const options = given.length > 1 ? given[given.length - 1] || {} : given[0] || {};
    const file = queue.shift() || null;
    store.asked.push({ title: String(options.title || ''), extensions: (options.filters || []).flatMap(filter => filter.extensions || []), answered: file });
    return file ? { canceled: false, filePaths: [file] } : { canceled: true, filePaths: [] };
  };
  return true;
}

// Puts the program's own Open window back.
function restoreOpenWindows(electron) {
  const store = globalThis.brightdeskTestOpen;
  if (!store) return false;
  electron.dialog.showOpenDialog = store.own;
  return true;
}

// Gives downloads back their own Save window.
function restoreSaveWindows(electron) {
  const store = globalThis.brightdeskTestDownloads;
  if (!store?.listener) return false;
  electron.session.defaultSession.off('will-download', store.listener);
  store.listener = null;
  return true;
}

// Reminders while To Do is closed make it start with the computer. This keeps that inside the test: in the program's
// main process, the folder where Linux desktops read what starts at sign-in is moved to a folder this check chose, and
// the Windows and macOS login-item request is noted instead of being made. Nothing in To Do is changed for the test.
function keepStartWithComputerHere(electron, folder) {
  const { app } = electron;
  const store = (globalThis.brightdeskTestStart ||= { getPath: app.getPath, setLoginItemSettings: app.setLoginItemSettings });
  store.asked = [];
  app.getPath = name => (name === 'appData' ? folder : store.getPath.call(app, name));
  app.setLoginItemSettings = settings => {
    store.asked.push(JSON.parse(JSON.stringify(settings)));
  };
  return true;
}

// Puts the program's own paths and login-item request back.
function restoreStartWithComputer(electron) {
  const store = globalThis.brightdeskTestStart;
  if (!store) return false;
  electron.app.getPath = store.getPath;
  electron.app.setLoginItemSettings = store.setLoginItemSettings;
  return true;
}

const inMain = action => `value => (${action})(process.mainModule.require('electron'), value)`;

// A word nobody else writes, put into every piece of customer content, so it can be looked for in what went out.
const marker = () => `BDT${crypto.randomBytes(5).toString('hex')}`;

// Looks for any of the words in what the stand-in internet received, in the spellings a request could carry them.
function findWords(carried, words) {
  const found = [];
  for (const { target, bytes } of carried) {
    const texts = [bytes.toString('latin1'), bytes.toString('utf8'), bytes.toString('utf16le')];
    for (const word of words) {
      const spellings = [word, encodeURIComponent(word), word.replace(/ /g, '+')];
      if (texts.some(text => spellings.some(spelling => text.includes(spelling)))) found.push({ target, word });
    }
  }
  return found;
}

class Cases {
  constructor() {
    this.results = [];
  }

  record(id, result, observed) {
    this.results.push({ id, result, observed });
    console.log(`${id}: ${result} - ${observed}`);
  }

  async check(id, what, steps) {
    try {
      const observed = await steps();
      // A known product gap is recorded as one, without stopping the rest; it is never counted as a pass.
      if (observed?.gap) this.record(id, 'Gap', observed.gap);
      else if (observed?.notRun) this.record(id, 'Not run', observed.notRun);
      else this.record(id, 'Pass', observed || what);
    } catch (error) {
      this.record(id, 'Fail', `${what}: ${error.message}`);
    }
  }

  failed() {
    return this.results.filter(item => item.result === 'Fail');
  }
}

// Accepts the Terms when the program asks for them (Linux packages do on first launch) and opens the work window.
async function openProduct(program, profile, internet) {
  const port = await freePort();
  const mainPort = await freePort();
  const child = start(program, profile, port, internet.port, [`--inspect=127.0.0.1:${mainPort}`]);
  const first = await Page.open(port, /(terms|index)\.html/i);
  if (/terms\.html/i.test(first.url)) {
    await until('the Terms', () =>
      first.run(`() => {
      const agree = document.querySelector('#agree');
      if (!agree) return false;
      agree.checked = true;
      agree.dispatchEvent(new Event('change', { bubbles: true }));
      const accept = document.querySelector('#accept');
      if (accept.disabled) return false;
      setTimeout(() => accept.click(), 50);
      return true;
    }`)
    );
  }
  first.close();
  const page = await Page.open(port, /index\.html/i);
  page.mainPort = mainPort;
  await until('Brightdesk To Do to finish opening', () => page.run("() => document.readyState === 'complete' && !!document.getElementById('todo-new-title') && window.BrightdeskFrame?.isStarted() === true && typeof todoTasks === 'function'"), 60);
  await pause(1500);
  await leaveHome(page);
  return { child, page };
}

const trace = what => process.env.BRIGHTDESK_ACCEPT_TRACE === '1' && console.log(`  ... ${what}`);
const tasks = page => page.run('() => JSON.parse(JSON.stringify(todoTasks()))');
const kept = page => page.run("() => localStorage.getItem('brightdesk-docs-v3') || ''");
const taskNamed = async (page, title) => (await tasks(page)).find(item => item.title === title);

// A view on the left: My Day, Important, Planned, Tasks or Completed.
async function showView(page, view) {
  await page.run(`view => document.querySelector('[data-todo-view="' + view + '"]').click()`, view);
  await until(`the ${view} view`, () => page.run(`view => state.todoView === view`, view), 10);
}

// Adds a task the way a person does: words in the Add a task box, then Enter.
async function addTask(page, words) {
  trace(`adding "${words}"`);
  await page.type('#todo-new-title', words);
  await page.press('Enter');
  await until(`the task "${words}"`, () => page.run("() => document.getElementById('todo-new-title').value === ''"), 10);
}

// Opens a task's details by clicking its words on the card.
async function openTask(page, title) {
  trace(`opening "${title}"`);
  await until(`the card of "${title}"`, () =>
    page.run(`title => {
      const card = [...document.querySelectorAll('.todo-task-card')].find(item => item.querySelector('.todo-task-text b')?.textContent === title);
      if (!card) return false;
      card.querySelector('.todo-task-text').click();
      return true;
    }`, title)
  );
  await until(`the details of "${title}"`, () => page.run(`title => { const field = document.querySelector('.todo-details input[aria-label="Task"]'); return !!field && field.getClientRects().length > 0 && field.value === title; }`, title));
}

// Changes one field in the open details pane, as picking a value does.
const setDetail = (page, caption, value) =>
  trace(`setting ${caption}`) || until(`the "${caption}" field`, () =>
    page.run(`(caption, value) => {
      const label = [...document.querySelectorAll('.todo-details label')].find(item => item.firstChild?.textContent?.trim() === caption);
      const field = label?.querySelector('input, select, textarea');
      if (!field) return false;
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }`, caption, value)
  );

async function search(page, words) {
  await page.run(`words => {
    const box = document.getElementById('todo-search');
    box.value = words;
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }`, words);
  return until(`search results for "${words}"`, () => page.run("() => [...document.querySelectorAll('.todo-task-card .todo-task-text b')].map(item => item.textContent)"), 20).then(found => (found.length ? found : Promise.reject(new Error(`Search for "${words}" found nothing.`))));
}

async function clearSearch(page) {
  await page.run(`() => {
    const box = document.getElementById('todo-search');
    box.value = '';
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }`);
}

const cardTitles = page => page.run("() => [...document.querySelectorAll('.todo-task-card .todo-task-text b')].map(item => item.textContent)");

// The local time of this minute, written the way To Do writes reminder times.
const LOCAL_MINUTE = `offset => {
  const now = new Date(Date.now() + offset * 60000);
  const two = value => String(value).padStart(2, '0');
  return now.toLocaleDateString('en-CA') + 'T' + two(now.getHours()) + ':' + two(now.getMinutes());
}`;

// One second of a quiet tone, made here, so dictation has real sound to work on without a microphone.
const DICTATE = `async () => {
  const sound = new Float32Array(16000);
  for (let i = 0; i < sound.length; i += 1) sound[i] = 0.05 * Math.sin((2 * Math.PI * 220 * i) / 16000);
  await window.brightdesk.startSpeech();
  try {
    const words = await window.brightdesk.recogniseSpeech(sound);
    return { started: true, answered: typeof words === 'string', words };
  } finally {
    await window.brightdesk.stopSpeech();
  }
}`;

const readReminders = file => JSON.parse(fs.readFileSync(file, 'utf8'));

async function main() {
  const program = process.argv[2] && path.resolve(process.argv[2]);
  if (!program || !fs.existsSync(program)) throw new Error('Give the path of the installed program.');
  const reportFile = process.argv.find(item => item.startsWith('--report='))?.slice('--report='.length);
  const label = process.argv.find(item => item.startsWith('--label='))?.slice('--label='.length) || 'installed program';

  const M = marker();
  // Every place customer words appear: a list, tasks, steps, notes, a file, and the folders on this computer.
  const words = {
    list: `Errands ${M}`,
    typedDue: `Pay invoice ${M} tomorrow`,
    invoice: `Pay invoice ${M}`,
    plants: `Water plants ${M}`,
    train: `Book train ${M}`,
    trainEdited: `Book train ${M} edited`,
    gone: `Delete me ${M}`,
    step: `Fill the can ${M}-step`,
    note: `Note words ${M}-note`,
    typedWhileFailing: `Typed while offline ${M}`,
    legacy: `Legacy task ${M}-legacy`,
    afterMove: `After the move ${M}`,
    attachment: `Attachment words ${M}-file`,
    whileClosed: `Water the seeds ${M}-closed`
  };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `brightdesk-accept-${M}-`));
  const profile = path.join(work, 'customer');
  const legacyProfile = path.join(work, 'earlier-customer');
  const attachmentName = `attachment ${M}.txt`;
  const attachmentFile = path.join(work, attachmentName);
  fs.writeFileSync(attachmentFile, `${words.attachment}\n`);
  const reminderFile = path.join(profile, 'reminders.json');

  const cases = new Cases();
  const internet = await standInInternet();
  let child;
  let page;
  let fontAskedAt = Infinity;
  let laterReminder;
  const report = { product: 'Brightdesk To Do', label, program, platform: `${os.type()} ${os.release()} ${os.version?.() || ''} (${process.platform} ${process.arch})`, commit: process.env.GITHUB_SHA || null, startedAt: new Date().toISOString() };
  report.notRun = [
    { id: 'OF-003 dictation words', reason: 'The test computers have no microphone; the speech model was run on generated sound, so speech recognition itself was not verified.' },
    { id: 'OF-007 language-resource download', reason: 'Brightdesk To Do offers no online language-resource download; its language packs are bundled and no dictionary pack has been released.' },
    { id: 'OF-012 interrupted migration', reason: 'The earlier storage key is only read and the current key is written by the next save; there is no separate migration write to interrupt.' }
  ];
  try {
    // ---------- First launch: offline from the start ----------
    ({ child, page } = await openProduct(program, profile, internet));

    await cases.check('OF-003', 'Make a list and tasks with due dates, priorities, steps and notes; organise, complete, delete, sort and search them', async () => {
      // A list, through the side's New list button and the product's own question box.
      await page.click('New list');
      await page.type('input[aria-label="Name of the new list"]', words.list);
      await page.click('Create');
      const list = await until('the new list', () => page.run(`name => (activeDoc().lists || []).find(item => item.name === name) || false`, words.list));
      await until('the list to be open', () => page.run(`id => state.todoView === 'list:' + id`, list.id));

      // Tasks typed into the Add a task box. "tomorrow" is read by To Do itself and becomes the due date.
      await addTask(page, words.typedDue);
      await addTask(page, words.plants);
      await addTask(page, words.train);
      await addTask(page, words.gone);
      const tomorrow = await page.run("() => { const day = new Date(); day.setDate(day.getDate() + 1); return day.toLocaleDateString('en-CA'); }");
      const invoice = await until('the invoice task', () => taskNamed(page, words.invoice));
      if (invoice.dueDate !== tomorrow || invoice.listId !== list.id) throw new Error(`"tomorrow" was not read as the due date, or the task is not in the list: ${JSON.stringify(invoice)}`);

      // Details of one task: priority, a due date, a note, a step, importance.
      await openTask(page, words.plants);
      await setDetail(page, 'Priority', 'high');
      await setDetail(page, 'Due date', '2031-03-14');
      await setDetail(page, 'Note', words.note);
      await page.type('.todo-details input[aria-label="New step"]', words.step);
      await page.press('Enter');
      await page.click('Mark as important');
      const plants = await until('the details to be kept', async () => {
        const task = await taskNamed(page, words.plants);
        return task?.priority === 'high' && task.dueDate === '2031-03-14' && task.notes === words.note && task.important && task.steps?.some(step => step.text === words.step) && task;
      });

      // Edit a task through its card's Edit form, then complete it.
      await page.run(`title => {
        const card = [...document.querySelectorAll('.todo-task-card')].find(item => item.querySelector('.todo-task-text b')?.textContent === title);
        [...card.querySelectorAll('button')].find(item => item.textContent === 'Edit').click();
      }`, words.train);
      await page.type('.todo-edit-form input[aria-label="Task title"]', words.trainEdited);
      // The form's own Save button (the title bar has a Save button too).
      await page.run("() => document.querySelector('.todo-edit-form button[type=\"submit\"]').click()");
      await until('the edited title', () => taskNamed(page, words.trainEdited));
      // Its round box on the card, as a click does.
      await until('the box that completes it', () => page.run(`title => { const box = [...document.querySelectorAll('input.todo-complete')].find(item => item.getAttribute('aria-label') === 'Complete: ' + title); if (!box) return false; box.click(); return true; }`, words.trainEdited));
      await until('the task to be completed', async () => (await taskNamed(page, words.trainEdited))?.completed === true);

      // Delete a task; the product asks with the browser's own question, which the customer approves.
      await page.run(`title => {
        window.confirm = () => true;
        const card = [...document.querySelectorAll('.todo-task-card')].find(item => item.querySelector('.todo-task-text b')?.textContent === title);
        [...card.querySelectorAll('button')].find(item => item.textContent === 'Delete').click();
      }`, words.gone);
      await until('the task to be deleted', async () => !(await taskNamed(page, words.gone)));

      // Organise: the invoice goes on My Day.
      await page.run(`title => {
        const card = [...document.querySelectorAll('.todo-task-card')].find(item => item.querySelector('.todo-task-text b')?.textContent === title);
        card.querySelector('button[aria-label="Add to My Day"]').click();
      }`, words.invoice);
      await until('the invoice on My Day', async () => (await taskNamed(page, words.invoice))?.myDay === true);

      // Sort the list by priority through the Sort menu: the high-priority task comes first.
      await page.run("() => document.querySelector('.bd-menu')?.hidePopover?.()");
      await page.click('Sort');
      await page.click('Priority');
      const order = await until('the tasks in priority order', async () => {
        const titles = await cardTitles(page);
        return titles[0] === words.plants && titles.includes(words.invoice) && titles;
      });
      const sorted = await page.run(`id => JSON.stringify(activeDoc().sorts?.['list:' + id] || null)`, list.id);

      // My Day and Completed show what they should.
      await showView(page, 'my-day');
      const myDay = await until('My Day', async () => {
        const titles = await cardTitles(page);
        return titles.includes(words.invoice) && titles;
      });
      await showView(page, 'completed');
      await until('Completed', async () => (await cardTitles(page)).includes(words.trainEdited));

      // Search all tasks, by the words of a note and by a title.
      await showView(page, 'tasks');
      const byNote = await search(page, `${M}-note`);
      if (!byNote.includes(words.plants)) throw new Error(`Search by note found ${JSON.stringify(byNote)}`);
      const byTitle = await search(page, 'Pay invoice');
      if (!byTitle.includes(words.invoice)) throw new Error(`Search by title found ${JSON.stringify(byTitle)}`);
      await clearSearch(page);

      await until('everything to be kept on this computer', async () => {
        const text = await kept(page);
        return [words.list, words.invoice, words.plants, words.trainEdited, words.step, words.note].every(word => text.includes(word)) && !text.includes(words.gone);
      }, 15);
      return `list "${words.list}" made; "${words.typedDue}" became "${words.invoice}" due ${invoice.dueDate}; another task got high priority, due ${plants.dueDate}, a note, a step and Important; a task was edited and completed, another deleted, one put on My Day (${JSON.stringify(myDay)}); sorting by priority gave ${JSON.stringify(order)} (kept as ${sorted}); search found the task by its note and by its title; everything was kept in local storage`;
    });

    await cases.check('OF-003 reminders', 'A reminder comes from the open window with no server, and later reminders are kept in a file on this computer', async () => {
      const asked = internet.asked.length;
      // A later reminder, kept for when the window is closed.
      await showView(page, 'tasks');
      await openTask(page, words.invoice);
      laterReminder = `${await page.run("() => { const day = new Date(); day.setDate(day.getDate() + 1); return day.toLocaleDateString('en-CA'); }")}T09:00`;
      await setDetail(page, 'Remind me', laterReminder);
      // A reminder for this minute, which the open window shows itself.
      await openTask(page, words.plants);
      await setDetail(page, 'Remind me', await page.run(LOCAL_MINUTE, 0));
      const shown = await until('the reminder to appear', () => page.run("() => { const box = document.querySelector('.todo-reminder'); return box && box.getClientRects().length ? box.innerText : false; }"), 45);
      if (!shown.includes(words.plants)) throw new Error(`The reminder showed: ${shown}`);
      await page.click('Dismiss');
      await until('the reminder to be dismissed', async () => (await taskNamed(page, words.plants))?.reminded === true);
      const invoice = await taskNamed(page, words.invoice);
      const file = await until('the reminder list on this computer', () => {
        try {
          const kept = readReminders(reminderFile);
          return kept.items.some(item => item.id === invoice.id && item.remindAt === laterReminder) && kept;
        } catch {
          return false;
        }
      }, 15);
      if (internet.asked.length !== asked) throw new Error(`Reminders asked the internet for: ${JSON.stringify(internet.asked.slice(asked))}`);
      return `the window showed the reminder for "${words.plants}" this minute and it was dismissed; the later reminder (${laterReminder}) was written to reminders.json in the profile (${file.items.length} kept); no request was made. Reminders while To Do is closed are checked in "OF-003 reminders while closed".`;
    });

    await cases.check('OF-003/OF-011 dictation', 'Dictation with the bundled speech model and no internet', async () => {
      const asked = internet.asked.length;
      const heard = await page.run(DICTATE);
      if (!heard.started || !heard.answered) throw new Error(JSON.stringify(heard));
      if (internet.asked.length !== asked) throw new Error(`Dictation asked the internet for: ${JSON.stringify(internet.asked.slice(asked))}`);
      return `the bundled speech model started, processed one second of generated sound and stopped without any network request; it produced ${heard.words.trim() ? `the words ${JSON.stringify(heard.words)}` : 'no words'} from synthetic sound (expected) - speech recognition itself was not verified. A real microphone was not used: the test computers have none.`;
    });

    await cases.check('OF-004', 'Attach a local file through the real file field; make the CSV export locally', async () => {
      await showView(page, 'tasks');
      await openTask(page, words.plants);
      const { root } = (await page.send('DOM.getDocument', { depth: -1 })).result;
      const { nodeId } = (await page.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.todo-details input[type="file"][aria-label="Add files"]' })).result;
      if (!nodeId) throw new Error('The Add files field is missing.');
      await page.send('DOM.setFileInputFiles', { nodeId, files: [attachmentFile] });
      const file = await until('the attached file', async () => (await taskNamed(page, words.plants))?.files?.find(item => item.name === attachmentName), 20);
      const back = await page.run(`async id => { const file = await window.BrightdeskTodoFiles.read(id); return file ? await file.text() : null; }`, file.id);
      if (!back?.includes(words.attachment)) throw new Error(`The attached file did not come back: ${JSON.stringify(back)}`);
      const listed = await page.run(`name => [...document.querySelectorAll('.todo-details .todo-file')].some(item => item.textContent === name)`, attachmentName);
      if (!listed) throw new Error('The attached file is not listed in the details.');

      // The CSV export through Share > Save tasks as CSV, caught in the window so its words can be checked;
      // "OF-004 export file" then writes the same file through the system's Save window.
      await page.run(`() => {
        window.__bdCaught = [];
        window.__bdCreate = URL.createObjectURL;
        window.__bdClick = HTMLAnchorElement.prototype.click;
        URL.createObjectURL = blob => { window.__bdCaught.push(blob); return window.__bdCreate.call(URL, blob); };
        HTMLAnchorElement.prototype.click = function () { if (!this.download) return window.__bdClick.call(this); window.__bdName = this.download; };
      }`);
      try {
        await page.click('Share');
        await page.click('Save tasks as CSV…');
        await until('the CSV to be made', () => page.run('() => window.__bdCaught.length > 0'), 10);
      } finally {
        await page.run('() => { URL.createObjectURL = window.__bdCreate; HTMLAnchorElement.prototype.click = window.__bdClick; }');
      }
      const csv = await page.run('async () => ({ name: window.__bdName, text: await window.__bdCaught.at(-1).text() })');
      const missing = [words.invoice, words.plants, words.trainEdited, words.step, words.note, words.list, 'high'].filter(word => !csv.text.includes(word));
      if (missing.length) throw new Error(`The CSV lacks ${JSON.stringify(missing)}: ${csv.text.slice(0, 300)}`);
      if (!(await kept(page)).includes(attachmentName)) throw new Error('The attachment was not kept with the task.');
      return `"${attachmentName}" was attached through the Add files field, kept on this computer and read back with its words; Share > Save tasks as CSV made "${csv.name}" (${csv.text.length} characters) with every task, list, step, note and priority.`;
    });

    await cases.check('OF-004 export file', 'Save the tasks as a CSV file through Share > Save tasks as CSV and the system\u2019s Save window, and read the file back from disk', async () => {
      let main;
      try {
        main = await Page.open(page.mainPort, /./, 'node');
      } catch (error) {
        return { notRun: `The program's main process could not be reached with --inspect (${error.message}), so the system's Save window could not be answered.` };
      }
      const folder = path.join(work, `Exported ${M}`);
      fs.mkdirSync(folder, { recursive: true });
      const file = path.join(folder, `Tasks ${M}.csv`);
      try {
        await main.run(inMain(answerSaveWindows), { save: [file] });
        await page.click('Share');
        await page.click('Save tasks as CSV\u2026');
        const asked = await until("the system's Save window and the file", async () => {
          const list = await main.run('() => globalThis.brightdeskTestDownloads.asked');
          return list.length && list.every(item => item.state !== 'progressing') && list;
        }, 30);
        if (asked.length !== 1 || asked[0].state !== 'completed') throw new Error(`To Do's Save window was asked for ${JSON.stringify(asked)}`);
        if (!/\.csv$/i.test(asked[0].suggested)) throw new Error(`The Save window suggested "${asked[0].suggested}", not a CSV file.`);
        const text = fs.readFileSync(file, 'utf8');
        const missing = [words.invoice, words.plants, words.trainEdited, words.step, words.note, words.list, 'high'].filter(word => !text.includes(word));
        if (missing.length) throw new Error(`The CSV file lacks ${JSON.stringify(missing)}: ${text.slice(0, 300)}`);
        return `in the installed program, Share > Save tasks as CSV opened the system's Save window for "${asked[0].suggested}" (${asked[0].type || 'no type given'}); the test answered it with "${path.basename(file)}" in a folder of its own, and To Do wrote a CSV file of ${Buffer.byteLength(text)} bytes, read back here from disk with every task, list, step, note and priority. The window was answered inside the program's main process, reached with --inspect, because an unattended test cannot click it.`;
      } finally {
        await main.run(inMain(restoreSaveWindows)).catch(() => {});
        main.close();
      }
    });

    await cases.check('OF-004 template import', 'Import an Excel template through File > New > Import a template and the system\u2019s Open window', async () => {
      let main;
      try {
        main = await Page.open(page.mainPort, /./, 'node');
      } catch (error) {
        return { notRun: `The program's main process could not be reached with --inspect (${error.message}), so the system's Open window could not be answered.` };
      }
      // An Excel template made here, the kind a customer downloads from a template website.
      const ExcelJS = require('exceljs');
      const name = `Template ${M}`;
      const file = path.join(work, `${name}.xlsx`);
      const book = new ExcelJS.Workbook();
      book.addWorksheet('Jobs').addRows([[`Checklist ${M}`], [], ['Task', 'Due date', 'Important'], [`Template task ${M}`, '2027-02-01', 'Yes']]);
      await book.xlsx.writeFile(file);
      const before = await page.run('() => window.brightdesk.templates.list()');
      try {
        await main.run(inMain(answerOpenWindows), { open: [file] });
        await page.click('File');
        await until('the New page', () => page.run(`() => {
          const button = document.querySelector('button[data-page="new"]');
          if (!button) return false;
          button.click();
          return button.getAttribute('aria-current') === 'page';
        }`), 15);
        await page.click('Import a template\u2026');
        const asked = await until("the system's Open window", async () => {
          const list = await main.run('() => globalThis.brightdeskTestOpen.asked');
          return list.length && list;
        }, 20);
        const listed = await until('the imported template', async () => (await page.run('() => window.brightdesk.templates.list()')).find(item => !before.some(old => old.id === item.id)), 30);
        const status = await until('the import message', () => page.run("() => document.querySelector('.bd-tpl-own [role=\"status\"]')?.textContent || ''"), 10);
        if (!/Template imported/.test(status)) throw new Error(`The File page said "${status}".`);
        const card = await until('the template card', () => page.run("id => !!document.querySelector('[data-own-template=\"' + id + '\"]')", listed.id), 10);
        if (asked.length !== 1 || !asked[0].extensions.some(type => /^xl/.test(type))) throw new Error(`To Do asked for these Open windows: ${JSON.stringify(asked)}`);
        return `in the installed program, File > New > Import a template\u2026 opened the system's Open window ("${asked[0].title}", file types: ${asked[0].extensions.join(', ')}); the test answered it with "${path.basename(file)}", made here with an Excel writer, and To Do's own import checks kept it as "${listed.name}", said "${status}" and showed it${card ? '' : ' (no card)'} under Your templates. The window was answered inside the program's main process, reached with --inspect, because an unattended test cannot click it.`;
      } finally {
        await main.run(inMain(restoreOpenWindows)).catch(() => {});
        main.close();
        await page.press('Escape').catch(() => {});
      }
    });

    await pause(8000);

    // Closes the window, so it comes last before the sudden stop below; the program is started again after it.
    await cases.check('OF-003 reminders while closed', "Turn on reminders while To Do is closed, close its window, and get the reminder from the program left running", async () => {
      let main;
      try {
        main = await Page.open(page.mainPort, /./, 'node');
      } catch (error) {
        return { notRun: `The program's main process could not be reached with --inspect (${error.message}), so starting with the computer could not be kept inside the test.` };
      }
      const startFolder = path.join(work, 'start-with-computer');
      fs.mkdirSync(startFolder, { recursive: true });
      const asked = internet.asked.length;
      try {
        await main.run(inMain(keepStartWithComputerHere), startFolder);
        await showView(page, 'tasks');
        await addTask(page, words.whileClosed);
        await openTask(page, words.whileClosed);
        // The task's own switch, as a click does.
        await until('the "while To Do is closed" switch', () => page.run(`() => {
          const box = document.querySelector('.todo-details .todo-while-closed input');
          if (!box || box.disabled || !box.getClientRects().length) return false;
          if (!box.checked) box.click();
          return true;
        }`), 20);
        await until('reminders to be on in the file', () => {
          try {
            return readReminders(reminderFile).on === true;
          } catch {
            return false;
          }
        }, 20);
        const remindAt = await page.run(LOCAL_MINUTE, 2);
        await setDetail(page, 'Remind me', remindAt);
        const task = await until('the reminder to be kept for later', async () => {
          const item = await taskNamed(page, words.whileClosed);
          try {
            return item && readReminders(reminderFile).items.some(kept => kept.id === item.id && kept.remindAt === remindAt) && item;
          } catch {
            return false;
          }
        }, 20);
        // Close the window as its close button does. To Do stays running for the reminder.
        const closed = await main.run(`() => {
          const { BrowserWindow } = process.mainModule.require('electron');
          const all = BrowserWindow.getAllWindows();
          for (const window of all) window.close();
          return all.length;
        }`);
        await until('the window to be closed', () => main.run(`() => process.mainModule.require('electron').BrowserWindow.getAllWindows().length === 0`), 20);
        const shown = await until('the reminder while the window is closed', () => {
          if (child.exitCode !== null || child.signalCode !== null) throw new Error('To Do stopped when its window was closed.');
          try {
            const list = readReminders(reminderFile);
            return list.shown.some(item => item.id === task.id && item.remindAt === remindAt) && !list.items.some(item => item.id === task.id) && list;
          } catch {
            return false;
          }
        }, 240);
        const windows = await main.run(`() => process.mainModule.require('electron').BrowserWindow.getAllWindows().length`);
        if (windows !== 0) throw new Error(`A window opened by itself: ${windows}`);
        const requests = await main.run('() => globalThis.brightdeskTestStart.asked');
        const entry = path.join(startFolder, 'autostart', 'org.brightdesk.todo.desktop');
        let started;
        if (process.platform === 'linux') {
          const text = fs.existsSync(entry) ? fs.readFileSync(entry, 'utf8') : '';
          if (!/^Exec=.* --background$/m.test(text)) throw new Error(`The sign-in entry was ${JSON.stringify(text)}`);
          started = `wrote its sign-in entry, with "--background", into the folder the test chose (${path.relative(work, entry)})`;
        } else {
          if (requests.length !== 1 || requests[0].openAtLogin !== true || !requests[0].args?.includes('--background')) throw new Error(`To Do asked to start with the computer with ${JSON.stringify(requests)}`);
          started = `asked to start with the computer with ${JSON.stringify(requests[0])}, which the test noted instead of making`;
        }
        if (internet.asked.length !== asked) throw new Error(`Reminders asked the internet for: ${JSON.stringify(internet.asked.slice(asked))}`);
        return `on "${words.whileClosed}", the "while To Do is closed" switch turned reminders on and To Do ${started}; with a reminder for ${remindAt}, closing the window (${closed}) left To Do running with no window, and at that time the program itself marked the reminder as shown in reminders.json (${shown.shown.length} shown, ${shown.items.length} still to come), with nothing asked of the internet. Whether the desktop drew the notification was not seen: the test computers have no one to look at the screen.`;
      } finally {
        await main.run(inMain(restoreStartWithComputer)).catch(() => {});
        main.close();
      }
    });
    page.close();
    await cutPower(child);

    // ---------- Interruption at the reminder file's write boundary, made on purpose while To Do is closed ----------
    // The writer puts the whole list into "reminders.json.<process>.tmp" and then renames it. Stopped before the
    // rename, it leaves a half-written temporary file beside the last complete list. That is made here.
    if (!fs.existsSync(reminderFile)) throw new Error(`The reminder list was not where To Do keeps it: ${reminderFile}`);
    const completeList = fs.readFileSync(reminderFile);
    fs.writeFileSync(`${reminderFile}.4242.tmp`, completeList.subarray(0, Math.floor(completeList.length / 2)));

    // ---------- Second launch: offline, same customer ----------
    ({ child, page } = await openProduct(program, profile, internet));

    await cases.check('OF-002/OF-003 reopen', 'Everything is there after a sudden stop and a restart', async () => {
      const all = await until('the earlier work', async () => {
        const list = await tasks(page);
        return [words.invoice, words.plants, words.trainEdited].every(title => list.some(item => item.title === title)) && list;
      }, 20);
      const plants = all.find(item => item.title === words.plants);
      const train = all.find(item => item.title === words.trainEdited);
      const invoice = all.find(item => item.title === words.invoice);
      if (plants.priority !== 'high' || plants.notes !== words.note || !plants.important || !plants.steps?.some(step => step.text === words.step) || !plants.files?.some(item => item.name === attachmentName)) throw new Error(`The details changed: ${JSON.stringify(plants)}`);
      if (!train.completed || !invoice.myDay || invoice.remindAt !== laterReminder || all.some(item => item.title === words.gone)) throw new Error('Completion, My Day, the reminder or the deletion was not kept.');
      const back = await page.run(`async id => { const file = await window.BrightdeskTodoFiles.read(id); return file ? await file.text() : null; }`, plants.files[0].id);
      if (!back?.includes(words.attachment)) throw new Error('The attached file was lost.');
      const lists = await page.run('() => (activeDoc().lists || []).map(item => item.name)');
      if (!lists.includes(words.list)) throw new Error(`The list was lost: ${JSON.stringify(lists)}`);
      await showView(page, 'tasks');
      const found = await search(page, `${M}-note`);
      await clearSearch(page);
      return `the list, all tasks with their due dates, priority, note, step, importance, My Day, completion, reminder and attached file were kept, and the deleted task stayed deleted (${all.length} tasks); search found ${JSON.stringify(found)}`;
    });

    await cases.check('OF-005', 'A reminder file stopped half way is ignored and the last complete one is used', async () => {
      const reminders = await until('the reminders to start', () => page.run("() => { const box = document.querySelector('.todo-while-closed input'); return box ? { disabled: box.disabled } : false; }"), 20);
      if (reminders.disabled) throw new Error('Reminders for a closed window could not start after the interrupted write.');
      await pause(3000);
      const list = readReminders(reminderFile);
      const invoice = await taskNamed(page, words.invoice);
      if (!list.items.some(item => item.id === invoice.id && item.remindAt === laterReminder)) throw new Error(`The complete reminder list was not kept: ${JSON.stringify(list)}`);
      if (!(await kept(page)).includes(words.note)) throw new Error('The tasks changed.');
      return `with a half-written reminders.json.4242.tmp left beside it, To Do started its reminders from the complete reminders.json, which still holds the later reminder (${laterReminder}); the tasks were unchanged. The tasks themselves live in Chromium's local storage, whose own journal cannot be stopped at a chosen byte from outside; the sudden stop after saving is covered by the reopen case.`;
    });

    await cases.check('OF-011', 'Bundled fonts and language packs work offline; a language that is not provided only affects itself', async () => {
      const fonts = await page.run(`async () => {
        const library = await window.brightdeskFonts.call('getLibrary');
        const families = library.value?.families || [];
        const bundled = families.filter(item => item.distribution === 'bundled' && item.status === 'ready');
        const first = bundled.find(item => item.files?.length);
        const face = first && (await window.brightdeskFonts.call('loadFace', first.id, first.files[0].face.id));
        const bytes = face?.value?.byteLength ?? face?.value?.length ?? 0;
        return { bundled: bundled.length, family: first?.family, bytes, error: library.error?.message || face?.error?.message };
      }`);
      if (!fonts.bundled || !fonts.bytes) throw new Error(`Bundled fonts: ${JSON.stringify(fonts)}`);
      const languages = await page.run(`async () => {
        const packs = await window.brightdesk.listLanguagePacks();
        const code = (packs.available || []).map(pack => pack.code).find(item => !/^en/i.test(item));
        const installed = code ? await window.brightdesk.installLanguagePack(code) : null;
        const proofing = code ? await window.brightdesk.setProofingLanguage(code) : null;
        let missing;
        try { await window.brightdesk.installLanguagePack('zz-ZZ'); missing = 'accepted'; } catch (error) { missing = error.message; }
        return { offered: (packs.available || []).length, code, installed, proofing, missing };
      }`);
      if (!languages.installed?.ok) throw new Error(`Language pack: ${JSON.stringify(languages)}`);
      if (languages.missing === 'accepted') throw new Error('A language that is not provided was accepted.');
      if (!(await kept(page)).includes(words.note)) throw new Error('The tasks changed.');
      return `${fonts.bundled} bundled font families, ${fonts.family} read (${fonts.bytes} bytes); language pack ${languages.code} of ${languages.offered} installed and chosen for proofing (${JSON.stringify(languages.proofing)}); a language that is not provided gave only its own message ("${languages.missing.slice(0, 120)}")`;
    });

    await cases.check('OF-011 spelling', 'A wrong word in a text box gets corrections offline', async () => {
      const set = await page.run("() => window.brightdesk.setProofingLanguage('en-AU')");
      await page.run(`() => {
        const box = document.createElement('textarea');
        box.id = 'spelling-box';
        box.spellcheck = true;
        box.lang = 'en-AU';
        box.style.cssText = 'position:fixed;left:200px;top:300px;width:600px;height:60px;z-index:2147483647;font:30px sans-serif;padding:0;border:0';
        document.body.append(box);
      }`);
      let choices = [];
      let tries = 0;
      // The checker of Windows starts with the first word, so type again until it answers.
      for (; tries < 12 && choices.length < 4; tries += 1) {
        await page.run("() => { const box = document.getElementById('spelling-box'); document.querySelector('.bd-spelling-menu')?.hidePopover(); box.value = ''; box.focus(); }");
        for (const key of 'recieved here ') {
          await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
          await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
        }
        await new Promise(done => setTimeout(done, 1000));
        for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: 240, y: 318, button: 'right', clickCount: 1 });
        await new Promise(done => setTimeout(done, 500));
        choices = await page.run("() => [...document.querySelectorAll('.bd-spelling-menu button')].map(button => button.textContent)");
      }
      // On some Macs no correction ever comes in one session, so keep what tells why.
      const seen = await page.run("() => { const box = document.getElementById('spelling-box'); return { text: box.value, focused: document.activeElement === box, windowFocused: document.hasFocus(), visibility: document.visibilityState, computer: navigator.languages }; }");
      await page.run("() => { document.querySelector('.bd-spelling-menu')?.hidePopover(); document.getElementById('spelling-box').remove(); }");
      if (!choices.includes('received')) throw new Error(`Spelling: ${JSON.stringify({ set, choices, tries, ...seen })}`);
      return `"recieved" was found wrong and "received" was offered on try ${tries} (${set.code || 'the checker of macOS'}; window focused: ${seen.windowFocused}, ${seen.visibility})`;
    });

    await cases.check('OF-007', 'The update check and a font download fail cleanly offline while work goes on and saves', async () => {
      fontAskedAt = Math.min(fontAskedAt, internet.asked.length);
      const outcome = await page.run(`async words => {
        const settle = promise => Promise.race([Promise.resolve(promise).then(value => ({ settled: true, value }), error => ({ settled: true, error: String(error?.message || error) })), new Promise(done => setTimeout(() => done({ settled: false }), 30000))]);
        const library = (await window.brightdeskFonts.call('getLibrary')).value;
        const wanted = library.families.find(item => item.status === 'download-required');
        const download = wanted ? settle(window.brightdeskFonts.call('download', wanted.id)) : Promise.resolve({ settled: true, value: 'none to download' });
        const update = settle(window.brightdesk.checkForUpdates());
        // Meanwhile a task is added through the Add a task box.
        const box = document.getElementById('todo-new-title');
        box.value = words;
        box.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('todo-create-form').requestSubmit();
        const [fontResult, updateResult] = await Promise.all([download, update]);
        const after = wanted && (await window.brightdeskFonts.call('getLibrary')).value.families.find(item => item.id === wanted.id);
        return { font: wanted?.family, fontId: wanted?.id, fontResult, statusAfter: after?.status, updateResult };
      }`, words.typedWhileFailing);
      if (!outcome.fontResult.settled || !outcome.updateResult.settled) throw new Error(`An optional action did not finish: ${JSON.stringify(outcome)}`);
      if (outcome.fontId && (!outcome.fontResult.value?.error || outcome.statusAfter !== 'download-required')) throw new Error(`The font download claimed to work offline or left something behind: ${JSON.stringify(outcome)}`);
      await until('the task added meanwhile to be kept', async () => (await kept(page)).includes(words.typedWhileFailing), 15);
      report.fontTried = outcome.fontId;
      return `font "${outcome.font}" download ended with "${String(outcome.fontResult.value?.error?.message || '').slice(0, 120)}" and stayed not downloaded; update check answered ${JSON.stringify(outcome.updateResult.value || outcome.updateResult.error).slice(0, 160)}; a task added meanwhile was saved`;
    });

    await cases.check('OF-008', 'After reconnecting, without a restart, the optional action works again and nothing is repeated by itself', async () => {
      internet.connected = true;
      const before = internet.asked.length;
      await pause(10000);
      const unasked = internet.asked.slice(before).filter(target => !UPDATE_HOSTS.test(target));
      if (unasked.length) throw new Error(`Requests nobody asked for after reconnecting: ${JSON.stringify(unasked)}`);
      await page.run("() => window.brightdeskFonts.call('refreshCatalogue')");
      if (!internet.reached.includes(FONT_HOST)) throw new Error('Asking for new fonts did not reach the catalogue after reconnecting.');
      const text = await kept(page);
      if (![words.note, words.typedWhileFailing, words.invoice].every(word => text.includes(word))) throw new Error('The work changed after reconnecting.');
      return 'nothing was asked for in the 10 seconds after reconnecting (the failed font download was not repeated); asking for new fonts reached the catalogue again; the tasks were unchanged';
    });
    internet.connected = false;
    page.close();
    await cutPower(child);

    // ---------- A damaged reminder list: the tasks are the real copy, so the list is made again from them ----------
    fs.writeFileSync(reminderFile, fs.readFileSync(reminderFile).subarray(0, 12));
    await cases.check('OF-005 damaged reminder list', 'A damaged reminders.json is made again from the tasks', async () => {
      ({ child, page } = await openProduct(program, profile, internet));
      const invoice = await until('the tasks', () => taskNamed(page, words.invoice), 20);
      const list = await until('the reminder list to be made again', () => {
        try {
          const read = readReminders(reminderFile);
          return read.items.some(item => item.id === invoice.id && item.remindAt === laterReminder) && read;
        } catch {
          return false;
        }
      }, 20);
      if (!(await kept(page)).includes(words.typedWhileFailing)) throw new Error('The tasks changed.');
      page.close();
      await cutPower(child);
      return `To Do opened with a damaged reminders.json and wrote it again from the tasks (${list.items.length} reminder(s), including ${laterReminder}); the tasks were unchanged`;
    });

    // ---------- Earlier storage key: a fresh customer whose tasks are kept the way earlier versions kept them ----------
    await cases.check('OF-012', 'Tasks kept under the earlier storage key are read offline and saved under the current one', async () => {
      ({ child, page } = await openProduct(program, legacyProfile, internet));
      await page.run(`words => {
        localStorage.removeItem('brightdesk-docs-v3');
        const now = new Date().toISOString();
        localStorage.setItem('brightdesk-docs-v2', JSON.stringify({ todo: { title: 'My tasks', tasks: [{ id: 'legacy-1', title: words, notes: '', dueDate: null, priority: 'low', completed: false, completedAt: null, createdAt: now, updatedAt: now }] } }));
      }`, words.legacy);
      await pause(4000);
      page.close();
      await cutPower(child);
      ({ child, page } = await openProduct(program, legacyProfile, internet));
      const moved = await until('the earlier task', () => taskNamed(page, words.legacy), 20);
      await showView(page, 'tasks');
      await until('the earlier task on screen', async () => (await cardTitles(page)).includes(words.legacy));
      await addTask(page, words.afterMove);
      await until('the earlier task to be saved under the current key', async () => {
        const text = await kept(page);
        return text.includes(words.legacy) && text.includes(words.afterMove);
      }, 15);
      page.close();
      await cutPower(child);
      return `the earlier task (priority ${moved.priority}) was shown in Tasks and, after a new task was added, both were saved under the current key. A move stopped half way was not tested: the earlier key is only read, and the current key is written by the next save.`;
    });
    page = null;
    child = null;

    // ---------- What went out ----------
    await cases.check('OF-010', 'No customer words, file names or folders were sent; only allowed places were asked for', async () => {
      const leaks = findWords(internet.carried, [M, profile, work]);
      if (leaks.length) throw new Error(`Customer words in requests: ${JSON.stringify(leaks)}`);
      const places = [...new Set(internet.asked)];
      const outside = places.filter(target => target !== FONT_HOST && !UPDATE_HOSTS.test(target));
      if (outside.length) throw new Error(`Places outside the allowlist: ${JSON.stringify(outside)}`);
      const earlyFont = internet.asked.slice(0, fontAskedAt).filter(target => target === FONT_HOST);
      if (earlyFont.length) throw new Error('The font catalogue was asked before the customer asked for a font.');
      return `${internet.carried.length} requests were inspected (start lines, headers and the start of each secure connection; the stand-in hangs up there, so nothing more could be sent); none carried the marker ${M}, the attached file's name or the customer folders. Places asked for: ${places.join(', ') || 'none'}`;
    });

  } catch (error) {
    const view = page ? await page.describe().catch(() => 'window gone') : 'no window';
    cases.record('run', 'Fail', `${error.message}\nWindow: ${view}\nProgram said: ${child?.said.slice(-1500)}`);
  } finally {
    page?.close();
    if (child) await cutPower(child);
    internet.close();
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }

  // Every gap and case that could not run is listed with its reason, beside the parts no unattended test can do.
  for (const item of cases.results.filter(result => result.result === 'Gap' || result.result === 'Not run')) report.notRun.push({ id: item.id, result: item.result, reason: item.observed });
  report.finishedAt = new Date().toISOString();
  report.cases = cases.results;
  report.addresses = [...new Set(internet.asked)];
  if (reportFile) {
    fs.mkdirSync(path.dirname(path.resolve(reportFile)), { recursive: true });
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
  }
  const failed = cases.failed();
  if (failed.length) throw new Error(`${failed.length} offline acceptance case(s) failed on ${label}: ${failed.map(item => item.id).join(', ')}`);
  const open = cases.results.filter(item => item.result !== 'Pass').map(item => `${item.id} (${item.result})`);
  console.log(`No offline acceptance case failed on ${label} (${report.platform}).${open.length ? ` Not passed and recorded as such: ${open.join(', ')}.` : ''}`);
}

module.exports = { keepStartWithComputerHere, restoreStartWithComputer, findWords, marker, openProduct, answerSaveWindows, restoreSaveWindows, answerOpenWindows, restoreOpenWindows };

if (require.main === module)
  main().then(
    () => process.exit(0),
    error => {
      console.error(error.message);
      process.exit(1);
    }
  );
