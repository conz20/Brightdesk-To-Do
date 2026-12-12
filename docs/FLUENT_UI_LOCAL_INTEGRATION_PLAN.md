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
