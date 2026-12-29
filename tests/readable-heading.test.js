"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const styles = fs.readFileSync(
  path.join(__dirname, "..", "src", "todo-window.css"),
  "utf8",
);
const { LOOKS } = require("../src/todo-extras.js");

const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];
const NIGHT = [12, 16, 20];

const cover = (colour, over, share) =>
  colour.map((x, i) => x * (1 - share) + over[i] * share);
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (colour) => {
  const [r, g, b] = colour
    .map((x) => x / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const readable = (behind, what) => {
  const contrast = 1.05 / (luminance(behind) + 0.05);
  assert.ok(
    contrast >= 4.5,
    `white text on ${what} has a contrast of only ${contrast.toFixed(2)}`,
  );
};
// How dark the black in this rule is, from 0 to 1. No such rule means no black at all.
const black = (selector, property) => {
  const start = styles.indexOf(`\n${selector} {`);
  if (start < 0) return 0;
  const body = styles.slice(
    styles.indexOf("{", start),
    styles.indexOf("}", start),
  );
  return Number(
    new RegExp(`${property}:\\s*rgba\\(0, 0, 0, ([.\\d]+)\\)`).exec(
      body,
    )?.[1] || 0,
  );
};

test("the heading can be read over the garden, however wide the window is", () => {
  const fade = black("html.bd-todo .todo-content:not(.has-colour)", "--fade");
  for (const sky of ["#2f7d86", "#a9bfa5"])
    readable(cover(parts(sky), BLACK, fade), `the garden sky ${sky}`);
});

test("the heading can be read over any photo", () => {
  const light = black(
    "html.bd-todo .todo-content.has-photo:not(.has-colour)",
    "--fade",
  );
  readable(
    cover(cover(WHITE, BLACK, 0.18), BLACK, light),
    "a white photo in light mode",
  );
  const dark = black(
    "html.bd-todo.bd-dark .todo-content.has-photo:not(.has-colour)",
    "--fade",
  );
  readable(
    cover(cover(WHITE, NIGHT, 0.55), BLACK, dark),
    "a white photo in dark mode",
  );
});

test("the small buttons can be read over any photo", () => {
  const button = black(
    "html.bd-todo .todo-content.has-photo .todo-tools button:not(:hover)",
    "background",
  );
  readable(
    cover(cover(WHITE, BLACK, 0.18), BLACK, button),
    "a button on a white photo",
  );
});

test("the plain colours are readable without a fade", () => {
  for (const [, name, colour] of LOOKS)
    if (colour) readable(parts(colour), name);
});

test("the fade is drawn behind the heading", () => {
  assert.match(
    styles,
    /\nhtml\.bd-todo \.todo-heading \{[^}]*linear-gradient\(var\(--fade, transparent\)/,
  );
});
