# Fluent UI local integration plan

## Purpose

Connect the already preserved Microsoft Fluent UI Web Components source to Brightdesk To Do only after its runtime dependency closure and offline packaging are complete. This is an integration plan, not a claim that the controls are already running in Brightdesk.

## Pinned upstream evidence

- Upstream repository: https://github.com/microsoft/fluentui
- Package: `@fluentui/web-components`
- Version at the imported source revision: `3.2.6`
- Source commit: `e94c027c56db4f2b5596fdcec57a2f7486c27ef0`
- Package manifest at that commit: `packages/web-components/package.json`
- Licence: MIT; retain the Microsoft copyright and MIT licence notice with every copied portion.

The package manifest identifies these runtime relationships:

| Relationship | Package | Declared range |
| --- | --- | --- |
| Direct dependency | `@fluentui/tokens` | `^1.0.0-alpha.25` |
| Direct dependency | `tslib` | `^2.1.0` |
| Peer dependency | `@microsoft/fast-element` | `^3.0.0` |
| Peer dependency | `@microsoft/focusgroup-polyfill` | `^1.5.0` |

The package is ESM (`type: module`) and exposes `dist/web-components.js`, `dist/web-components.min.js`, and an ESM tree under `dist/esm/`. Its README documents a pre-bundled browser distribution and local NPM installation. The package also documents Fluent theme tokens and component registration. The exact resolved package versions and all transitive licences must be recorded in the Brightdesk lockfile and notices before use.

## Current Brightdesk To Do boundary

- The current To Do UI is implemented in the Electron renderer.
- Task creation, updates, completion, deletion and filtering are handled by `src/todo-service.js`.
- The task integration tests are in `tests/todo-ui-integration.test.js`.
- The imported Microsoft TypeScript, templates and styles in `src/vendor/microsoft/fluentui-web-components/` are preserved source snapshots. They are not currently imported by the renderer.
- The To Do data model and local-save flow must remain owned by Brightdesk. Fluent UI may provide presentation controls only; it must not replace the task service or storage logic.

## Safe integration sequence

1. Resolve and pin the complete runtime dependency closure from the same upstream package revision. Record exact versions, integrity hashes and licence notices. No floating version ranges in the Brightdesk lockfile.
2. Produce a local browser bundle from the pinned package and its resolved dependencies. Package it within the Electron app; do not use a CDN, network import, Microsoft account, Graph API or remote service.
3. Add the local bundle to the renderer with the strict existing Content Security Policy. Verify the bundle loads under `file://` in the packaged Electron build and that no external network request is attempted.
4. Pilot only the To Do task-card checkbox and task action buttons. Keep task actions connected to `BrightdeskTodoService`; preserve labels, form behaviour, focus visibility, keyboard operation and Brightdesk colours.
5. Add automated tests for registration, local-only loading, task completion, restore, deletion, keyboard access, reduced motion and error handling. Run the repository's existing `npm test` suite and release preflight.
6. Only after the pilot passes, consider additional Fluent controls. Do not replace all native controls in one bulk change.

## Acceptance checks

- Every runtime asset is included in the packaged app and works with the network disabled.
- No CDN, Google Fonts, Microsoft Graph, Microsoft sign-in, telemetry or cloud API is added.
- The MIT notice and all dependency notices are present and verified by `npm run verify:licenses`.
- Existing To Do task-service behaviour and local storage remain unchanged.
- Accessibility and keyboard tests pass with real controls in Electron, not only source-string tests.
- Windows, macOS and Linux package verification is recorded separately. A successful source test is not a substitute for a native installer test.

## Current status

**Not integrated yet.** The upstream source snapshot is preserved; the runtime dependency closure, local bundle, Brightdesk theme mapping and packaged Electron verification remain outstanding. This explicit status prevents the source import from being mistaken for a working product feature.


## Dependency-closure audit — 12 December 2026

A source-level audit was performed against the copied TypeScript files in this PR and the pinned Microsoft upstream revision above. The result is that the current source snapshot is **not a self-contained or compile-ready copy**. This confirms the integration gate above; do not wire these files into the renderer yet.

### Missing local source dependencies identified

The copied component files import shared package files that are not present in this PR's vendor snapshot, including:

- `fluent-design-system.ts`
- `patterns/start-end.ts`
- Utility modules: `apply-mixins.ts`, `autofocus.ts`, `element-internals.ts`, `focusgroup.ts`, `orientation.ts`, `request-idle-callback.ts`, `support.ts`, `template-helpers.ts`, `typings.ts`, `unique-id.ts`, and `whitespace-filter.ts`
- Component dependencies used by other copied controls: `listbox/` (used by dropdown) and `label/` (used by textarea)

The source import list was also compared with the upstream component folders. Some component definitions import `*.styles.js` and `*.template.js`, but this snapshot contains the generated `*.styles.css` and `*.template.html` files without the corresponding `*.styles.ts` and `*.template.ts` build sources. The button and checkbox source families also do not yet include their `*.definition.ts` registration modules.

### Runtime dependency gap

The pinned upstream package manifest declares these runtime relationships:

| Kind | Package | Upstream declared range |
| --- | --- | --- |
| Direct | `@fluentui/tokens` | `^1.0.0-alpha.25` |
| Direct | `tslib` | `^2.1.0` |
| Peer | `@microsoft/fast-element` | `^3.0.0` |
| Peer | `@microsoft/focusgroup-polyfill` | `^1.5.0` |

These dependencies are not currently declared and locked by this product. The upstream ranges must not be copied directly as floating Brightdesk dependency pins. Resolve exact versions and integrity hashes, audit every transitive licence, and update `package.json`, `package-lock.json` and third-party notices together before building a local bundle.

### Required next steps before renderer integration

1. Copy the missing shared source and component dependencies from the exact pinned upstream commit, preserving their file-level copyright/licence notices where applicable.
2. Complete the component closure for each intended control, including its definition, template and styles source files; do not copy only the rendered HTML/CSS outputs.
3. Resolve exact dependency versions and lockfile integrity data. Do not use a CDN or network imports at runtime.
4. Add a test that checks every relative import in the vendored TypeScript tree resolves inside the pinned vendor folder, and separately checks that every external runtime import is declared and locked.
5. Compile and bundle the selected control set locally, then test it in the packaged Electron app with the network disabled before wiring the To Do task checkbox/action-button pilot to `BrightdeskTodoService`.

**Audit result:** source files copied = yes; relative dependency closure = incomplete; runtime dependency closure = incomplete; renderer integration = not done; offline packaged runtime test = not done.


## Follow-up source closure work — 12 December 2026

The first source-copy audit identified missing files. The selected **button and checkbox** source graph has since been extended in commit [6a001c8](https://github.com/conz20/Brightdesk-To-Do/commit/6a001c804c9326a60c611959fedf25b4d3866a41) with 19 exact upstream files:

- Shared Fluent registration, patterns, helper utilities and design-token references.
- Button definition, TypeScript styles, TypeScript template and registration entry point.
- Checkbox definition, TypeScript styles, TypeScript template and registration entry point.
- A source-closure test at `tests/fluentui-source-closure.test.js`.

The test checks the selected button/checkbox source files, the retained MIT notice, every relative source import and the external import boundary. It does not compile TypeScript or verify a running Electron component.

### Updated gap status

| Area | Current state |
| --- | --- |
| Button relative TypeScript source imports | Source files now present; guarded by the new test |
| Checkbox relative TypeScript source imports | Source files now present; guarded by the new test |
| Other copied Fluent UI component families | Still incomplete; each needs its own closure audit |
| Runtime package dependencies | Not declared or locked in To Do yet |
| Brightdesk theme mapping | Not done; Fluent token references need mapping to Brightdesk-owned tokens |
| Local compile/bundle | Not done |
| Renderer integration | Not done |
| Offline packaged-app test | Not done |

The selected pilot's external import boundary is currently `@microsoft/fast-element`. The package-level upstream manifest also declares other direct/peer dependencies for the full library; do not add all of them blindly for this subset. Resolve only the dependencies required by the selected source graph, pin exact versions and integrity data, and verify all licences before changing the product manifest or lockfile.

The source snapshot must not be called compile-ready or a working product feature until the focused source test, TypeScript compilation, local bundle, Brightdesk theme, keyboard/accessibility tests and network-disabled packaged-app test all pass.


## Pinned source integrity and FAST dependency review — 12 December 2026

The button/checkbox source pilot now has `src/vendor/microsoft/fluentui-web-components/SOURCE_MANIFEST.json`. It records Git blob hashes for all 25 selected Microsoft source files at Fluent UI commit `e94c027c56db4f2b5596fdcec57a2f7486c27ef0`. The matching `tests/fluentui-source-closure.test.js` recomputes each Git blob SHA-1 from the local bytes, checks the exact expected file list and MIT notice, and verifies local relative imports. Both files are identical across the nine existing Microsoft UI import PRs. The same test runs under the existing `npm test` script.

### FAST runtime dependency qualification

The selected button/checkbox source graph imports `@microsoft/fast-element` as its only external module. Microsoft's `microsoft/fast` repository at commit `cc7d9f5c47f8cd36c9b1cd5fc7058db33f8bb2a6` contains `packages/fast-element/package.json` (Git blob `b873eae50763545d2732c39242524009ad6c5ad2`) declaring version `3.1.4`, MIT licence, and no dependencies, peer dependencies or optional dependencies. The Fluent UI Web Components peer range permits FAST Element 3.x.

A separate npm catalogue lookup returned `3.1.0` for `@microsoft/fast-element` and reported zero dependencies. That differs from the FAST repository's current package manifest version. The published tarball version and integrity hash have not been confirmed from registry metadata in this task, so do not add `3.1.4` or a floating range to Brightdesk's `package.json` or lockfile yet. This is a deliberate dependency gate, not a missing source file.

Before runtime integration, confirm an exact published FAST Element 3.x package, record its tarball integrity and MIT notice, lock it in `package.json`/`package-lock.json`, run the licence and audit checks, locally compile/bundle the pilot, map the component tokens to Brightdesk-owned tokens, and verify the packaged Electron renderer with networking disabled. No FAST dependency or renderer code has been added by this source-integrity batch.


## Updated source-closure status — 12 December 2026

The copied Fluent UI Web Components source snapshot has since been expanded from the original button/checkbox pilot to an identical 59-file source closure across all nine in-scope product repositories. It now covers button, checkbox, text input, dialog, dropdown, listbox and option, including shared helpers and typography styling. The exact upstream revision remains Microsoft Fluent UI Web Components `3.2.6` at commit `e94c027c56db4f2b5596fdcec57a2f7486c27ef0`, under MIT.

The current manifest is `SOURCE_MANIFEST.json` (59 file hashes); the corresponding test is `tests/fluentui-source-closure.test.js`. Identical Git blob IDs across the nine product branches are manifest `bd7b06cb6cd4438da9a9be2294eaf9cca2ec8b0f` and test `24bc006783b56f699418df183db6795c650a546a`. The test verifies byte-level Git blob hashes, exact file membership, presence of the MIT notice, local relative imports and that `@microsoft/fast-element` is the only external import in this selected component graph.

This remains a vendored source snapshot, not working UI. The FAST Element package/tarball version and integrity must be confirmed before changing package manifests or lockfiles. Do not use a CDN or runtime network dependency. Next gates are: verify the published FAST Element tarball and MIT metadata; add a pinned, locked, locally bundled dependency; compile and bundle the 59-file graph; translate Microsoft design tokens to Brightdesk-owned tokens; register the selected elements in the relevant product renderer; and prove the packaged Electron app functions with networking disabled. No runtime wiring or installer artifact is claimed by this source-import work.
