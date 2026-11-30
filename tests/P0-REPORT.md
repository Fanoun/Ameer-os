# PR #84 — P0 closure report

**Current PR state:** Draft / open / not merged. Merge remains blocked until the latest-head CI and the 500-seed stress run finish successfully.

## 1. Operation coverage

### Seeded random operations
Eight reproducible seeds × 80 generated operations = 640 attempts. The production validator ran after every operation, with real application `save()` followed by real `load()`. Counts below distinguish attempted operations from operations that changed persisted state.

| Operation | Record type | Attempted | Effective |
|---|---|---:|---:|
| Add | Transactions | 27 | 27 |
| Edit | Transactions | 27 | 25 |
| Delete unlinked | Transactions | 30 | 29 |
| Add | Advances | 18 | 18 |
| Payroll | Advances + transactions | 32 | 32 |
| Add | Debts | 15 | 15 |
| Edit | Debts | 28 | 28 |
| Pay | Debts | 28 | 28 |
| Delete unpaid | Debts | 25 | 8 |
| Add | Habits | 24 | 24 |
| Complete | Habits | 23 | 20 |
| Archive / restore | Habits | 27 | 27 |
| Add | Tasks | 26 | 26 |
| Complete | Tasks | 16 | 16 |
| Delete | Tasks | 24 | 24 |
| Add | Savings | 20 | 20 |
| Add | Goals | 32 | 32 |
| Edit | Goals | 22 | 22 |
| Delete empty | Goals | 31 | 17 |
| Add | Recurrences | 30 | 30 |
| Record | Recurrences | 18 | 13 |
| Delete | Recurrences | 34 | 24 |
| Add | Projects | 20 | 20 |
| Add | Project milestones | 29 | 29 |
| Complete | Project milestones | 34 | 34 |

Lower effective counts in the random run are no-op attempts when no eligible record exists; they are not treated as proof of critical coverage. Critical categories are forced separately below.

### Critical-path coverage
Eight seeds × four deterministic cycles = 32 effective executions per category. CI fails below 20.

| Critical operation | Executed |
|---|---:|
| Add advance | 32 |
| Payroll deducting an advance | 32 |
| Attempt to delete advance with incoming transaction references | 32 |
| Add debt | 32 |
| Pay debt | 32 |
| Attempt to delete debt after payments | 32 |
| Add habit | 32 |
| Complete habit | 32 |
| Attempt to delete habit with completion logs | 32 |
| Add project | 32 |
| Delete project | 32 |
| Add goal | 32 |
| Delete empty goal | 32 |
| **Delete records with incoming references (advance + habit)** | **64** |

Each operation is followed by the actual application `save()`, actual `load()`, and production backup validation.

## 2. Mutation testing

Both defects were injected into a temporary application source copy, detected by the production invariant, and the temporary defects were not retained.

| Mutation | Seed | Minimized sequence | Result |
|---|---|---|---|
| Delete habit without deleting its logs | `0x48414217` | `delete-habit-with-existing-logs` (1 step) | Detected |
| Delete advance without cleaning incoming references | `0xADA011CE` | `delete-advance-with-linked-transaction` (1 step) | Detected |

The seed drives fixture variation. Production guards now refuse deletion of a habit with logs and an advance referenced by a financial transaction.

## 3. Explicit scenarios

- Legacy advance with `repaid` but no `repayments` → payroll → deletion attempt.
- Debt with recorded payments → deletion attempt is refused.
- Backup import in the middle of a sequence using the real `importData()` and a FileReader stub.
- Real `save()` + `load()` after each operation; import also verifies a pre-import safety snapshot.

## 4. Buttons

The original 187 controls remain represented: 175 legacy action contracts plus 12 dedicated navigation/record actions. One additional recovery control, **مسح إعدادات الخادم**, was added and tested, bringing the current total to 188 buttons. CI reports 188 unique semantic test IDs.

### Eight bottom tabs

| Label | `data-testid` | Action | Args |
|---|---|---|---|
| القيادة | `nav-cockpit` | `navigate` | `["cockpit"]` |
| التحليلات | `nav-insights` | `navigate` | `["insights"]` |
| الرئيسية | `nav-home` | `navigate` | `["home"]` |
| المال | `nav-money` | `navigate` | `["money"]` |
| الديون | `nav-debts` | `navigate` | `["debts"]` |
| المشاريع | `nav-projects` | `navigate` | `["projects"]` |
| المهام | `nav-tasks` | `navigate` | `["tasks"]` |
| الإعدادات | `nav-settings` | `navigate` | `["settings"]` |

### Four financial agenda actions

| `data-testid` | Action | Args / target |
|---|---|---|
| `agenda-open-transaction-eh63r5` | `openTransactionRecord` | `["tx-income-01"]` |
| `agenda-open-transaction-so0og5` | `openTransactionRecord` | `["tx-expense-02"]` |
| `agenda-open-transaction-evnva5` | `openTransactionRecord` | `["tx-wallet-03"]` |
| `agenda-open-transaction-1v66hx5` | `openTransactionRecord` | `["recurrence-01"]` |

Tests verify the effect, not just the click: tabs activate the matching view; each financial agenda action opens and focuses the exact transaction or recurrence ID. The full button test uses `confirm() => true`, FileReader, file-selection input, and download-anchor stubs. The 175 legacy action/argument contracts remain compared against their baseline.

## 5. CSP, Worker settings, and secrets

- Exact `connect-src` Worker origin: **`https://ameer-os.nnpcvqrmsk.workers.dev`**.
- `validPushWorkerBase()` parses with `new URL()`, compares the exact origin, and rejects non-canonical authority/path values.
- Rejected bypass cases: evil suffix domain, userinfo redirect, HTTP scheme, alternate port, uppercase host, and extra path.
- An invalid stored URL displays an Arabic warning. `pushRequest()` refuses it without sending a request. Local unsubscribe still runs, and **مسح إعدادات الخادم** clears the stored URL and token.
- The exact origin is accepted; the enable-and-test path reaches `/config`, `/subscribe`, `/schedule`, and `/alerts`.
- Chromium CSP test blocks HTTP and unrelated HTTPS origins while permitting the exact Worker.
- The phone setup page documents the pinned origin and the coordinated code/CSP/test changes required if the Worker origin changes.
- Repository-wide CI secret scan: 51 text files scanned, 8 credential-pattern classes, 0 findings. Binary archives were excluded. No literal APP_TOKEN, VAPID private key, GitHub token, AWS key, or bearer credential was found in the scanned text files.
- Application-source audit confirms no `eval()`, `new Function()`, or `Function()` calls.

## 6. Decision log and diffs

See [P0 decision log](P0-DECISIONS.md). Test changes are narrow and recorded there. No validator rule was weakened. The critical coverage loop was reduced from 20 to 4 cycles per seed only after the 8-seed total remained 32 effective executions per critical category, above the required 20.

## 7. CI links and current state

- [Validate app #329 — passed](https://github.com/Fanoun/Ameer-os/actions/runs/46398656226) — critical coverage, mutation, explicit scenarios, 188 unique IDs, and 51-file secret scan.
- [Validate app #333 — passed](https://github.com/Fanoun/Ameer-os/actions/runs/46398814551) — 43 steps successful, including no-dynamic-code audit.
- [Latest Validate app #338](https://github.com/Fanoun/Ameer-os/actions/runs/46399454536) — in progress when this report was prepared.
- [500-seed invariant stress #12](https://github.com/Fanoun/Ameer-os/actions/runs/46398814660) — in progress. A manual `workflow_dispatch` and nightly schedule are configured. On failure, the minimized seed fixture is uploaded and committed to a dedicated failure branch.

## 8. Not verified

- Owner's real localStorage data opening correctly on iPhone.
- Full reload on the owner's iPhone.
- The seven quick-add actions on the owner's device.
- Real iOS push permission and delivery through the live Worker after CSP.
- Production GitHub Pages deployment on the eventual merge SHA (not applicable until merge).

**PR #84 remains Draft and unmerged.** No onclick migration has started.
