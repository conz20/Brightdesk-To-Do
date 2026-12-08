"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const manifest = require("../package.json");
const lock = require("../package-lock.json");

test("ExcelJS remains on its approved version and resolves patched nested unzipper", () => {
  assert.equal(manifest.dependencies?.exceljs, "4.4.0");
  assert.equal(manifest.overrides?.exceljs?.uuid, "11.1.1");
  assert.equal(manifest.overrides?.exceljs?.unzipper, "0.12.5");

  const exceljsUnzipper =
    lock.packages?.["node_modules/exceljs/node_modules/unzipper"] ??
    lock.packages?.["node_modules/unzipper"];
  assert.equal(exceljsUnzipper?.version, "0.12.5");
  assert.equal(exceljsUnzipper?.resolved, "https://registry.npmjs.org/unzipper/-/unzipper-0.12.5.tgz");
  assert.equal(exceljsUnzipper?.integrity, "sha512-tXYOi9R57Uj/2Z25SOs5RRSzq886MBQj2gY8dPL+xl/kv6s6SvByoKfAtvfVeEuhntWDgjd2o9p2lb4TVPAz0A==");

  const allLockedUnzipperVersions = Object.entries(lock.packages ?? {})
    .filter(([name]) => name === "node_modules/unzipper" || name.endsWith("/node_modules/unzipper"))
    .map(([, metadata]) => metadata.version);
  assert.ok(allLockedUnzipperVersions.length >= 1);
  for (const version of allLockedUnzipperVersions) {
    const [major, minor, patch] = version.split(".").map(Number);
    assert.ok(major > 0 || minor > 12 || (minor === 12 && patch >= 5),
      "unzipper must be at least 0.12.5, found " + version);
  }
});
