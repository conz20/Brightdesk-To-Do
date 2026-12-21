# Brightdesk To Do — Offline-First and Rust Implementation Status

**Repository:** `Brightdesk-To-Do`  
**Scope:** This standalone application only. Brightdesk Suite is separate.  
**Current overall state:** **Not yet evidenced**.

## Rust native support inventory

A Rust Cargo workspace, N-API 8 `brightdesk-engine`, `src/rust-engine.js`, JavaScript fallback, preload/main IPC, native build script and `rust:*` package scripts are present. Current exports include source chunking/analysis and embedding-vector normalisation/similarity/ranking. Actual use in To Do recurring-task/due-date/reminder workflows and measured benefit are not yet evidenced.

**Candidate workload to profile:** Profile local recurring-task expansion, due-date calculations, sorting/prioritisation and reminder scheduling for large task sets. Reuse the current engine or add a bounded deterministic operation only after benchmarking the existing JS path.

Required outcome:
- Verify packaged native loading in the actual To Do application across Windows, macOS and Linux.
- Connect Rust to a real local task/recurrence/due-date calculation path only if benchmarks show benefit.
- Ensure native and JavaScript paths return equivalent results across time zones, daylight-saving boundaries, recurrence rules and invalid inputs.
- Keep the native call bounded, deterministic, input-validated and crash-safe; preserve normal task behaviour with JS fallback.
- Rust must be local-only. No remote embedding provider, cloud reminder service or network request.

## Offline-first acceptance record

| Requirement | Status | Evidence / commit |
| --- | --- | --- |
| Clean offline installation and first launch | Not yet evidenced | Outstanding |
| Create, edit, complete, save, close and reopen tasks | Not yet evidenced | Outstanding |
| Product workflow: lists, priorities, due dates, recurrence and supported local reminders | Not yet evidenced | Outstanding |
| Local search, organisation and export as supported | Not yet evidenced | Outstanding |
| Interrupted-save and recovery behaviour | Not yet evidenced | Outstanding |
| Local workflow continues during loss of connectivity | Not yet evidenced | Outstanding |
| Optional update/language-resource failure affects only that feature | Not yet evidenced | Outstanding |
| Approved optional functionality returns without app restart | Not yet evidenced | Outstanding |
| Outbound destinations limited to approved official update/resource hosts | Not yet evidenced | Outstanding |
| No task content, names, notes or paths leave the device | Not yet evidenced | Outstanding |
| Installed fonts/dictionaries/language resources work offline | Not yet evidenced | Outstanding |
| Local migration and task preservation offline | Not yet evidenced | Outstanding |
| Rust native module loads and serves a real To Do workflow | Not yet evidenced | Outstanding |
| JavaScript fallback parity including recurrence/time-zone cases | Not yet evidenced | Outstanding |
| Rust format, Clippy, Cargo tests and Node/N-API integration tests | Not yet evidenced | Outstanding |
| Windows packaged native runtime verification | Not yet evidenced | Outstanding |
| macOS packaged native runtime verification | Not yet evidenced | Outstanding |
| Linux packaged native runtime verification | Not yet evidenced | Outstanding |

## Evidence format

Record repository, full commit SHA, build/version, OS/version/architecture, network isolation method, procedure, results, recurrence/time-zone test fixtures, benchmark and CI/report links. Do not include private tasks or local paths in logs.

A Rust module existing in the repository does not prove To Do uses it in an actual local workflow.

## Packaged Rust evidence, 20 December 2026

Commit `bfe75e9964387f3bd14de54a96a798e932a7a947`, Node.js 26.14.0, Rust 1.100.1, Electron 45.8.0, GitHub-hosted runners.

| Build | Result | Rust inside the packaged program |
| --- | --- | --- |
| [Build win installer](https://github.com/conz20/Brightdesk-To-Do/actions/runs/50559978625/job/156008489699) | success | Loaded and gave the right answer (win32 x64) |
| [Build mac installer](https://github.com/conz20/Brightdesk-To-Do/actions/runs/50559978625/job/156008489657) | success | Loaded and gave the right answer (darwin arm64) |
| [Build linux installer](https://github.com/conz20/Brightdesk-To-Do/actions/runs/50559978625/job/156008489628) | success | Loaded and gave the right answer (linux x64) |

Benchmark on Linux x64 (two cores): Local task search, 5.4 MB: JavaScript 2.97 ms, Rust 2.59 ms (1.15x). Same result. **The gain is too small to notice.**

## Installed product evidence, 20 December 2026

`node scripts/verify-installer.js <win|mac|linux> <installer folder>` installs the finished installer, makes work through the product's own window with the internet cut off, ends the program without warning, opens it again, loses and regains the connection, installs again over the top, checks the work is still there, and uninstalls. Node.js 26.14.0, Electron 45.8.0.

| System | Result |
| --- | --- |
| Windows Server 2025 x64, installer, commit `7525dc8`, [GitHub job 156180912631](https://github.com/conz20/Brightdesk-To-Do/actions/jobs/156180912631) | Passed |
| macOS arm64, disk image and package, commit `7525dc8`, [GitHub job 156180912582](https://github.com/conz20/Brightdesk-To-Do/actions/jobs/156180912582) | Passed |
| Linux x64, deb and AppImage, commit `7525dc8`, [GitHub job 156180912593](https://github.com/conz20/Brightdesk-To-Do/actions/jobs/156180912593) | Passed |
| Later merges of `main`, on Linux x64 from the source | Full test suite, required Rust and offline use passed; the installers are built and tested again in the pull request |
| macOS on Intel processors | Outstanding: GitHub's free Macs are Apple silicon; the universal build is not yet run on an Intel Mac |

The internet is replaced by a local stand-in that records every request made by the windows and by the program behind them. Nothing was requested until new fonts were asked for, and then only `raw.githubusercontent.com` was contacted. Automatic updates stay switched off until a release exists.

A Rust module that was cut short ended the whole program on Linux. Its length is now checked before loading, and the JavaScript version takes over. The check has unit tests here; opening the packaged program with a damaged module was done in Planner and Lists.

**Still outstanding:** upgrading from an older version (no earlier release exists, so the same version was installed again), Intel Macs, and importing and exporting files through the installed window while offline. With every network connection removed from the test computer, the full test suite passes, including a font download that drops halfway.
