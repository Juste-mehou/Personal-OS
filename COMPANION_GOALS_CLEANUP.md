# Companion Goals and button cleanup, v0.9.3

No SQL migration, provider configuration or worker deployment is required. Existing migration 013 remains the backend contract.

## Shared interface

Companion Goals uses the original Annual, Quarterly, Monthly and Reflections components and an isolated copy of the Compass component. It receives only companion-owned goals/reflections. Personal goals storage, mutation handlers and seeded timeline are not used. The personal Compass target date is omitted. Existing companion goals, notes and reflection writing are projected into this interface without importing personal data. Goal-status vocabulary is translated to the existing planning API, with deferred/dropped UI status retained. Compass changes flag annual goals for review; child goals retain parent links. Activity-linked goals cannot be deleted until their links are removed.

## Button inventory

| Control | Change |
|---|---|
| Save plan to cloud | Removed from ordinary views; debounced automatic cloud saving replaces it. |
| Download planning draft | Moved under Other tools → Recovery. |
| Reload cloud plan | Moved under Other tools → Recovery with discard confirmation. |
| Retry saving | Recovery-only action after validation/network/conflict trouble. |
| Cancel activity | Removed: duplicate of the activity Status field. |
| Close Companions header | Removed: workspace tab already has its own close control. |
| Day & goals header | Replaced by Return to day, visible only outside the plan view. |
| Generic Add goal / Add reflection and per-record editor launchers | Replaced by the existing personal Goals interface's period/bucket and reflection editing controls. |
| Edit, Save/Cancel inside a form, Add, Delete, goal review, period/date navigation | Retained: each performs an actual editing or navigation action. |
| Rich writing formatting controls | Retained: direct writing functions. |
| AI/session/settings/record tools | Remain under Other tools; they retain current backend functions. |

## Saving and recovery

Schedule and goals tabs for the same companion share a document, revision and in-flight request. Typing into plan fields and rich writing keeps a local draft and schedules a cloud save. The reused goal/reflection forms keep their own explicit Save/Log actions (like the personal interface); those actions update the shared document and trigger automatic cloud saving. A global manual Save is unnecessary.

Immutable pending requests are retained on uncertain outcomes. Accepted uploads advance the revision while preserving edits made in flight, then save the newer version. Validation errors/conflicts pause automatic attempts and keep local writing; Recovery provides retry/download/reload. No automatic conflict overwrite or periodic paid AI calls are added.

Tests: desktop/phone-width SQL-backed browser checks for reused goals tabs, companion Compass/reflection persistence without the removed global buttons, quotes, adjacent duplication, calendar and retained activity drafts. Unit check for shared automatic saving, in-flight edits, next revisions and account isolation. Current database planning tests remain applicable.
