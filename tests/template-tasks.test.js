"use strict";

// An Excel template becomes a list of tasks, with due dates, notes, important marks and done tasks where it has them.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  tasksFromRows,
  previewHtml,
  openTemplate,
} = require("../src/template-tasks");
const templates = require("../src/todo-templates");
const service = require("../src/todo-service");

const ROWS = [
  ["Moving house checklist"],
  [],
  ["Task", "Due date", "Important", "Done", "Notes", "Who"],
  [
    "Book the removal van",
    new Date(Date.UTC(2027, 0, 15)),
    "Yes",
    "No",
    "Ask for a quote first",
    "Sam",
  ],
  ["Change the address at the bank", "2027-01-20", "", "Yes", "", "Ivy"],
  ["Pack the kitchen", "next week", "", "", "Plates last", ""],
  ["", "", "", "", "", ""],
];

test("the title line is left out and each named column finds its place in a task", () => {
  const { tasks } = tasksFromRows(ROWS);
  assert.equal(tasks.length, 3, "empty rows make no task");
  assert.deepEqual(tasks[0], {
    title: "Book the removal van",
    dueDate: "2027-01-15",
    notes: "Ask for a quote first\nWho: Sam",
    priority: "normal",
    important: true,
    completed: false,
  });
  assert.equal(tasks[1].dueDate, "2027-01-20");
  assert.equal(tasks[1].completed, true);
  assert.equal(
    tasks[1].notes,
    "Who: Ivy",
    "a column To Do has no place for is kept in the notes",
  );
});

test("a date that cannot be read leaves the task without a due date, and says so", () => {
  const { tasks, warnings } = tasksFromRows(ROWS);
  assert.equal(tasks[2].dueDate, null);
  assert.ok(warnings.some((line) => /dates could not be read/.test(line)));
});

test("a template without column names uses its first column as the tasks", () => {
  const { tasks } = tasksFromRows([["Milk"], ["Eggs"], ["Bread"]]);
  assert.deepEqual(
    tasks.map((task) => task.title),
    ["Milk", "Eggs", "Bread"],
  );
  assert.ok(tasksFromRows([[]]).warnings.some((line) => /No tasks/.test(line)));
});

test("the preview shows the tasks with every word escaped", () => {
  const html = previewHtml([
    {
      title: "<b>Pack</b>",
      dueDate: "2027-01-01",
      important: true,
      completed: true,
    },
  ]);
  assert.match(html, /☑ &lt;b&gt;Pack&lt;\/b&gt;/);
  assert.match(html, /due 2027-01-01/);
});

test("the kept copy is read with each formula giving the value it showed", async () => {
  const ExcelJS = require("exceljs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "todo-template-"));
  const file = path.join(dir, "template.xlsx");
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Jobs").addRows([
    ["Task", "Due"],
    [{ formula: '"Call "&"Mum"', result: "Call Mum" }, "2027-02-01"],
  ]);
  await book.xlsx.writeFile(file);
  try {
    const made = await openTemplate(file);
    assert.equal(made.kind, "todo-list");
    assert.deepEqual(
      made.tasks.map((task) => [task.title, task.dueDate]),
      [["Call Mum", "2027-02-01"]],
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an imported template becomes a new list, named after it, holding its tasks", () => {
  let lists = service.addList([], "Moving house checklist");
  const made = templates.buildImported(service, lists, {
    title: "Moving house checklist",
    ...tasksFromRows(ROWS),
  });
  assert.equal(
    made.lists.at(-1).name,
    "Moving house checklist 2",
    "a list with the same name gets a number behind it",
  );
  assert.equal(made.tasks.length, 3);
  assert.ok(made.tasks.every((task) => task.listId === made.listId));
  assert.equal(made.tasks[1].completed, true);
  assert.equal(made.tasks[0].important, true);
  assert.throws(
    () => templates.buildImported(service, lists, null),
    /could not be opened/,
  );
});
