"use strict";

// The window side of imported templates in To Do: an Excel template becomes a new list of tasks.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (file) =>
  fs.readFileSync(path.join(__dirname, "..", "src", file), "utf8");

test("an imported template is drawn in a frame that runs nothing and fetches nothing", () => {
  const gallery = read("frame/template-gallery.js");
  assert.match(gallery, /frame\.setAttribute\(['"]sandbox['"], ['"]['"]\)/);
  assert.match(
    gallery,
    /default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:/,
  );
  assert.doesNotMatch(gallery, /allow-scripts|allow-same-origin/);
});

test("the File page passes the imported templates to the gallery and closes before opening one", () => {
  assert.match(
    read("frame/file-area.js"),
    /own: product\.templates\.own && \{ \.\.\.product\.templates\.own, open: id => then\(\(\) => product\.templates\.own\.open\(id\)\)\(\) \}/,
  );
});

test("an Excel template is read into tasks by the main process and added as a new list", () => {
  const win = read("todo-window.js");
  assert.match(
    win,
    /window\.BrightdeskTodoTemplates\.buildImported\(service\(\), myLists\(\), await window\.brightdesk\.templates\.open\(id\)\)/,
  );
  assert.match(win, /keepLists\(made\.lists\)/);
  const main = read("main.js");
  assert.match(main, /families: \[['"]sheet['"]\]/);
  assert.match(
    main,
    /require\(['"]\.\/template-tasks['"]\)\.openTemplate\(file\)/,
  );
  assert.match(
    main,
    /require\(['"]\.\/template-tasks['"]\)\.previewTemplate\(file\)/,
  );
});

test("the window reaches imported templates only by id, never by a file path", () => {
  const preload = read("preload.js");
  const start = preload.indexOf("templates: Object.freeze({");
  assert.ok(start > 0);
  assert.doesNotMatch(
    preload.slice(start, preload.indexOf("}),", start)),
    /path|file/i,
  );
});
