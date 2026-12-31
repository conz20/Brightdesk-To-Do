"use strict";

// Turns the rows of an Excel template into tasks: a name, and where the template has them, a due date,
// notes, a priority, an important mark and whether it is done. Anything else in a row is kept in the notes.

const MOST_TASKS = 2000;
const MOST_TITLE_LINES = 3;
const NAMES = {
  title: /^(task|tasks|title|name|to ?do|item|action|what)$/i,
  dueDate: /^(due|due date|date|deadline|by|when)$/i,
  notes: /^(notes?|details?|description|comments?)$/i,
  priority: /^(priority)$/i,
  important: /^(important|star|starred|flag|flagged)$/i,
  completed: /^(done|complete|completed|finished|status)$/i,
};
const YES = /^(yes|y|true|x|✓|✔|done|complete|completed|finished|1)$/i;

const words = (value) => {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (value && typeof value === "object")
    return String(
      value.result ??
        value.text ??
        (Array.isArray(value.richText)
          ? value.richText.map((part) => part.text).join("")
          : ""),
    );
  return String(value ?? "").trim();
};
const filled = (row) =>
  Array.isArray(row) ? row.filter((cell) => words(cell)).length : 0;

function dateOf(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime()))
    return value.toISOString().slice(0, 10);
  const text = words(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (!iso) return null;
  const date = new Date(`${iso[1]}-${iso[2]}-${iso[3]}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === `${iso[1]}-${iso[2]}-${iso[3]}`
    ? date.toISOString().slice(0, 10)
    : null;
}
const priorityOf = (value) => {
  const text = words(value).toLowerCase();
  if (/^(high|urgent|1)$/.test(text)) return "high";
  if (/^(low|3)$/.test(text)) return "low";
  return "normal";
};

function tasksFromRows(input) {
  const rows = (Array.isArray(input) ? input : []).map((row) =>
    Array.isArray(row) ? row : [],
  );
  const notes = new Set();
  let start = 0;
  while (start < rows.length - 1 && filled(rows[start]) === 0) start += 1;
  // A title line above the column names is left out.
  for (
    let line = 0;
    line < MOST_TITLE_LINES && filled(rows[start]) <= 1;
    line += 1
  ) {
    let next = start + 1;
    while (next < rows.length && filled(rows[next]) === 0) next += 1;
    if (next >= rows.length || filled(rows[next]) < 2) break;
    start = next;
  }
  const head = rows[start] || [];
  const roles = head.map(
    (cell) =>
      Object.keys(NAMES).find((role) => NAMES[role].test(words(cell))) || null,
  );
  const hasNames = roles.includes("title") || roles.filter(Boolean).length >= 2;
  if (!hasNames) roles.splice(0, roles.length, "title");
  if (hasNames && !roles.includes("title"))
    roles[roles.findIndex((role) => !role)] = "title";
  const at = (role) => roles.indexOf(role);
  const tasks = [];
  for (const row of rows.slice(hasNames ? start + 1 : start)) {
    const title = words(row[at("title")]).slice(0, 240);
    if (!title) continue;
    const dueDate = at("dueDate") >= 0 ? dateOf(row[at("dueDate")]) : null;
    if (at("dueDate") >= 0 && words(row[at("dueDate")]) && !dueDate)
      notes.add("dates");
    const more = row
      .map((cell, place) =>
        place !== at("title") && !roles[place] && words(cell)
          ? `${hasNames ? `${words(head[place]) || `Column ${place + 1}`}: ` : ""}${words(cell)}`
          : "",
      )
      .filter(Boolean);
    tasks.push({
      title,
      dueDate,
      notes: [at("notes") >= 0 ? words(row[at("notes")]) : "", ...more]
        .filter(Boolean)
        .join("\n")
        .slice(0, 10000),
      priority:
        at("priority") >= 0 ? priorityOf(row[at("priority")]) : "normal",
      important: at("important") >= 0 && YES.test(words(row[at("important")])),
      completed: at("completed") >= 0 && YES.test(words(row[at("completed")])),
    });
  }
  if (tasks.length > MOST_TASKS) notes.add("too-many");
  if (!tasks.length) notes.add("empty");
  return {
    tasks: tasks.slice(0, MOST_TASKS),
    warnings: [...notes].map((code) => NOTE_WORDS[code]),
  };
}

const NOTE_WORDS = {
  dates:
    "Some dates could not be read, so those tasks have no due date. You can add them yourself.",
  "too-many":
    "The template had more than 2000 tasks, so only the first 2000 were kept.",
  empty: "No tasks were found in this file, so the list starts empty.",
};

const escape = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );

// The preview shows the tasks as To Do will make them.
function previewHtml(tasks) {
  const lines = tasks
    .slice(0, 40)
    .map(
      (task) =>
        `<li style="padding:6px 0;border-bottom:1px solid #e5e5e5">${task.completed ? "☑" : "☐"} ${escape(task.title)}${task.dueDate ? ` <span style="color:#666">· due ${escape(task.dueDate)}</span>` : ""}${task.important ? " ★" : ""}</li>`,
    )
    .join("");
  return `<ul style="font-family:sans-serif;list-style:none;padding:16px;margin:0">${lines}</ul>`;
}

// Reads the first sheet of the kept copy. A formula gives the value it last showed, never the formula itself.
async function rowsOfWorkbook(file) {
  const ExcelJS = require("exceljs");
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(file);
  const sheet = book.worksheets[0];
  const rows = [];
  sheet?.eachRow({ includeEmpty: true }, (row, number) => {
    rows[number - 1] = [];
    row.eachCell({ includeEmpty: true }, (cell, column) => {
      const value = cell.value;
      rows[number - 1][column - 1] =
        value && typeof value === "object" && "formula" in value
          ? (value.result ?? "")
          : (value ?? "");
    });
  });
  return {
    title: sheet?.name || "",
    rows: Array.from(rows, (row) => row || []),
  };
}

async function openTemplate(file) {
  const { rows } = await rowsOfWorkbook(file);
  return { kind: "todo-list", ...tasksFromRows(rows) };
}

async function previewTemplate(file) {
  const made = await openTemplate(file);
  return { html: previewHtml(made.tasks), importWarnings: made.warnings };
}

module.exports = { tasksFromRows, previewHtml, openTemplate, previewTemplate };
