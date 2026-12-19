'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
const { build } = require('../package.json');

// The installer leaves the "build" part out of package.json, so the installed program cannot read from it.
test('the program does not need the build settings to start', () => {
  const unguarded = main.split('\n').filter(line => /packageConfig\.build\./.test(line) && !/packageConfig\.build\?\./.test(line));
  assert.deepEqual(unguarded, []);
});

test('Windows gets the same product ID as the installer, so reminders carry the right name', () => {
  const [, id] = /setAppUserModelId\('([^']+)'\)/.exec(main) || [];
  assert.equal(id, build.appId);
});
