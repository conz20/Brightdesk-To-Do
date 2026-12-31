"use strict";
// The right-click menu of a task card: My Day, importance, completing, due dates, moving and deleting.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const win = fs.readFileSync(path.join(root, "src", "todo-window.js"), "utf8");
const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
const start = win.indexOf("function openTaskMenu");
const menu = win.slice(start, win.indexOf("function showLists", start));
const service = require("../src/todo-service.js");

test("every task card opens the menu on a right-click, where the mouse is", () => {
  assert.match(
    win,
    /card\.addEventListener\('contextmenu', event => openTaskMenu\(event, card\.dataset\.taskId\)\)/,
  );
  assert.match(menu, /event\.preventDefault\(\)/);
  assert.match(menu, /left: event\.clientX, bottom: event\.clientY/);
});

test("My Day, importance and completing each say what a click will do", () => {
  assert.match(menu, /task\.myDay \? 'Remove from My Day' : 'Add to My Day'/);
  assert.match(
    menu,
    /task\.important \? 'Remove importance' : 'Mark as important'/,
  );
  assert.match(
    menu,
    /task\.completed \? 'Mark as not completed' : 'Mark as completed'/,
  );
  assert.match(
    menu,
    /service\(\)\.completeInList\(todoTasks\(\), task\.id, !task\.completed\)/,
  );
});

test("due today and tomorrow use the local calendar; Remove due date only shows when there is one", () => {
  assert.match(menu, /set\(\{ dueDate: today\(\) \}\)/);
  assert.match(menu, /set\(\{ dueDate: dayAfter\(\) \}\)/);
  assert.match(
    win,
    /date\.setDate\(date\.getDate\(\) \+ 1\);\s*return date\.toLocaleDateString\('en-CA'\);/,
  );
  assert.match(
    menu,
    /\.\.\.\(task\.dueDate \? \[\{ caption: 'Remove due date', pick: \(\) => set\(\{ dueDate: '' \}\) \}\] : \[\]\)/,
  );
});

test("an empty due date really removes it, as the menu relies on", () => {
  const task = service.createTask({ title: "Buy milk", dueDate: "2027-01-02" });
  assert.equal(service.updateTask(task, { dueDate: "" }).dueDate, null);
  assert.equal(service.updateTask(task, { listId: null }).listId, null);
});

test("Move task to… offers Tasks and the other lists, and Delete task asks first", () => {
  assert.match(menu, /\{ id: null, name: 'Tasks', own: false \}/);
  assert.match(
    menu,
    /\.filter\(place => place\.id !== \(task\.listId \|\| null\)\)/,
  );
  assert.match(menu, /window\.confirm\(`Delete “\$\{task\.title\}”\?`\)/);
  assert.match(menu, /service\(\)\.deleteTask\(todoTasks\(\), task\.id\)/);
});

test("every word of the menu is in every window-words file", () => {
  const dir = path.join(root, "src", "window-words");
  const files = fs.readdirSync(dir).filter((name) => name.endsWith(".json"));
  assert.ok(files.length >= 51, `${files.length} window-words files`);
  const phrases = [
    "Add to My Day",
    "Remove from My Day",
    "Mark as important",
    "Remove importance",
    "Mark as completed",
    "Mark as not completed",
    "Due today",
    "Due tomorrow",
    "Remove due date",
    "Move task to…",
    "Delete task",
    "Tasks",
  ];
  for (const name of files) {
    const words = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
    for (const phrase of phrases)
      assert.ok(
        typeof words[phrase] === "string" && words[phrase].trim(),
        `${name}: ${phrase}`,
      );
  }
});

test("the README describes the menu", () => {
  assert.match(readme, /Right-click a task for quick changes/);
});
