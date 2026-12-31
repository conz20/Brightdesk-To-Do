# Local To Do task operation state

> **Status:** Product implementation brief. This document does not claim that reminder scheduling or all task workflows are implemented.

## Scope

Brightdesk To Do owns task records, due dates, recurrence rules, completion state, lists and user-facing reminder preferences. Any background-work queue is separate from the user's own tasks.

## Candidate local operations

- Import and export task lists from explicitly selected local files.
- Validate due dates, recurrence definitions, list references and duplicates before applying changes.
- Persist the state of large imports/exports so a restart does not silently lose the operation.
- Show progress and allow safe cancellation before a task batch is committed.
- Keep user tasks and reminder preferences local; do not introduce cloud scheduling, provider accounts or network notifications.

## Boundaries

Do not store user task content inside a generic background-job event payload. Do not create a duplicate task model in Common Libraries. A background record should contain only the operation identifier, type, state, progress, checkpoint version and a sanitised error code.

## Acceptance checks

Test malformed dates, recurrence boundaries, duplicate tasks, import rollback, cancellation, restart recovery, local data preservation and export round-trips.