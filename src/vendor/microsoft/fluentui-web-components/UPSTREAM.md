# Microsoft Fluent UI Web Components — upstream provenance

- Repository: https://github.com/microsoft/fluentui
- Component package: `@fluentui/web-components`
- Package version observed in the upstream package manifest: `3.2.6`
- Source revision copied: `e94c027c56db4f2b5596fdcec57a2f7486c27ef0`
- Revision date: 2026-12-11
- Licence: MIT; see `LICENSE` in this folder.
- Upstream package folder: https://github.com/microsoft/fluentui/tree/e94c027c56db4f2b5596fdcec57a2f7486c27ef0/packages/web-components

## Component families preserved

- button
- checkbox
- dialog
- menu
- menu-item
- text-input

The copied source files are kept in their original component folders. They have not been wired into Brightdesk runtime. The source depends on FAST, Fluent UI shared patterns, tokens and other modules. Integrate only after vendoring the complete local dependency closure, adding all dependency notices, adapting the theme to Brightdesk's own branding, and passing accessibility and product tests.

No Microsoft CDN, account, cloud API or remote runtime connection is used.


## Additional source files copied — 12 December 2026

Commit: https://github.com/conz20/Brightdesk-To-Do/commit/6a001c804c9326a60c611959fedf25b4d3866a41

Nineteen additional files were copied from the exact upstream source revision above. All 19 resulting Git blob hashes match the corresponding upstream blob hashes.

The added source completes the relative TypeScript source graph for the selected **button** and **checkbox** pilot controls:

- Shared source: `fluent-design-system.ts`, `patterns/start-end.ts`.
- Shared helpers: `utils/apply-mixins.ts`, `autofocus.ts`, `element-internals.ts`, `support.ts`, `template-helpers.ts`, `typings.ts`, and `display.ts`.
- Shared styling source: `theme/design-tokens.ts` and `styles/states/index.ts`.
- Button: `button.definition.ts`, `button.styles.ts`, `button.template.ts`, and `define.ts`.
- Checkbox: `checkbox.definition.ts`, `checkbox.styles.ts`, `checkbox.template.ts`, and `define.ts`.

The new `tests/fluentui-source-closure.test.js` checks that the pilot source files are present, the MIT notice remains present, every relative import resolves inside this pinned vendor folder, and the pilot's only external module import is `@microsoft/fast-element`.

This is still a **source-only** improvement. The To Do package does not yet declare or pin `@microsoft/fast-element`; the selected source has not been compiled or bundled; Brightdesk theme variables have not yet been mapped; and no renderer or task-service code has been changed. The other copied component families (including dropdown, menu, radio, tab, dialog and textarea) have not had their full relative dependency closures completed.
