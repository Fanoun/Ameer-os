# PR #84 — P0 closure report

**Current PR state:** Draft / open / not merged. Merge remains blocked until the latest-head CI and the 500-seed stress run finish successfully.

## 1. Operation coverage

### Seeded random operations
Eight reproducible seeds × 80 generated operations = 640 attempts. The production validator ran after every operation, with real application `save()` followed by real `load()`. Counts below distinguish attempted operations from operations that changed persisted state.

| Operation | Record type | Attempted | Effective | Real `save()` | Real `load()` |
|---|---|---:|---:|---:|---:|
| Add | Transactions | 26 | 26 | 52 | 26 |
| Edit | Transactions | 26 | 26 | 52 | 26 |
| Delete unlinked | Transactions | 20 | 20 | 40 | 20 |
| Add | Advances | 24 | 24 | 48 | 24 |
| Payroll | Advances + transactions | 23 | 23 | 46 | 23 |
| Add | Debts | 19 | 19 | 38 | 19 |
| Edit | Debts | 16 | 16 | 32 | 16 |
| Pay | Debts | 28 | 28 | 56 | 28 |
| Delete unpaid | Debts | 25 | 11 | 36 | 25 |
| Add | Habits | 21 | 21 | 42 | 21 |
| Complete | Habits | 24 | 17 | 41 | 24 |
| Archive / restore | Habits | 19 | 19 | 38 | 19 |
| Add | Tasks | 21 | 21 | 42 | 21 |
| Edit | Tasks | 20 | 20 | 40 | 20 |
| Complete | Tasks | 22 | 22 | 44 | 22 |
| Delete | Tasks | 21 | 21 | 42 | 21 |
| Add | Savings | 21 | 21 | 42 | 21 |
| Add | Goals | 15 | 15 | 30 | 15 |
| Edit | Goals | 30 | 30 | 60 | 30 |
| Delete empty | Goals | 20 | 11 | 31 | 20 |
| Add | Recurrences | 25 | 25 | 50 | 25 |
| Record | Recurrences | 32 | 22 | 54 | 32 |
| Delete | Recurrences | 15 | 14 | 29 | 15 |
| Add | Projects | 27 | 27 | 54 | 27 |
| Edit | Projects | 23 | 22 | 45 | 23 |
| Delete | Projects | 17 | 14 | 31 | 17 |
| Add | Project milestones | 30 | 30 | 60 | 30 |
| Complete | Project milestones | 30 | 20 | 50 | 30 |

Lower effective counts in the random run are no-op attempts when no eligible record exists; they are not treated as proof of critical coverage. Critical categories are forced separately below.

### Instrumented save/load counts — Validate app #382, SHA `ed82f542e4587739bbbe31657e9ce7e92ae7538d`

Instrumentation wrapped the real application functions and measured calls during each operation, including calls made internally by the application handlers and the explicit persistence round-trip.

| Suite | Operations | Real `save()` calls | Real `load()` calls | Startup loads |
|---|---:|---:|---:|---:|
| Seeded random: 8 × 80 | 640 | 1,225 | 648 | 8 |
| Critical paths: 8 × 4 × 13 | 416 | 736 | 424 | 8 |
| **Combined** | **1,056** | **1,961** | **1,072** | **16** |

Every operation observed at least one real `save()` and one real `load()`. Load totals include one startup load per JSDOM harness; save totals include application-handler saves as well as the explicit round-trip save.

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
| Delete habit with logs after a seeded random prefix | `0x5EED2026` | `add-habit → add-goal → add-task → add-task → complete-habit → delete-habit` (6 steps) | Detected at step 6, after 5 preceding operations |

The seed drives fixture variation. Production guards now refuse deletion of a habit with logs and an advance referenced by a financial transaction. The delayed mutation begins without the target habit/log, creates the linked history through the sequence, and proves the injected deletion defect is not detected until step 6.

## 3. Explicit scenarios

- Legacy advance with `repaid` but no `repayments` → payroll → deletion attempt.
- Debt with recorded payments → deletion attempt is refused.
- Backup import in the middle of a sequence using the real `importData()` and a FileReader stub.
- Real `save()` + `load()` after each operation; import also verifies a pre-import safety snapshot.

## 4. Buttons

**Button audit counts:**

| Measure | Count | Evidence |
|---|---:|---|
| Described / action-characterized | 188 | 175 legacy contracts + 12 dedicated controls + 1 recovery control |
| Implemented in the populated UI fixture | 188 | Complete-fixture DOM |
| Unique semantic `data-testid` | 188 | No missing or duplicate IDs |
| Dedicated outcome/effect assertions | 12 | 8 tab visibility/active-state checks + 4 exact-record open/focus checks |

Additional smoke coverage: 188/188 buttons were clicked without runtime errors; 176 inline handlers compiled. The 175 legacy action/argument contracts are compared to the pre-migration baseline. A click smoke is not counted as a verified business effect.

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

## 5. Worker/CSP separation

Worker identity, CSP pinning, push subscription policy, and the phone setup guide are excluded from PR-A and tracked in PR-B #86 (Draft).

**Read-only evidence:**
- The owner-pasted Cloudflare dashboard identifies the connected Worker as `ameer-os`, with hostname `ameer-os.nnpcvqrmsk.workers.dev` and account subdomain `nnpcvqrmsk.workers.dev`. This hostname source is the owner's dashboard text, not an inference.
- The repository file `push-worker/wrangler.toml` declares `name = "ameer-os-push"`. This conflicts with the dashboard Worker name `ameer-os`.
- The Cloudflare Workers Build check fails on base `main` SHA `5a8165fb419f1fb1310650097af785e96475149d` and on the old PR head. Therefore the failure is pre-existing relative to PR #84.
- **Not established:** the first commit that ever failed, exact Cloudflare error text, actual Root directory, Build command, Deploy command, or whether the connected build auto-deploys to script `ameer-os`. The pasted dashboard text did not include values for those fields and the Cloudflare build logs were not accessible through the available GitHub data.
- No `wrangler.toml`, Cloudflare setting, Worker name, or live deployment was changed. PR-B remains Draft pending owner decision.

## 6. Decision log and diffs

See [P0 decision log](P0-DECISIONS.md). Test changes are narrow and recorded there. No validator rule was weakened. The critical coverage loop was reduced from 20 to 4 cycles per seed only after the 8-seed total remained 32 effective executions per critical category, above the required 20.

## 7. CI and stress-run evidence

- [Validate app #382](https://github.com/Fanoun/Ameer-os/actions/runs/46448952501) passed on PR-A code/test SHA `ed82f542e4587739bbbe31657e9ce7e92ae7538d`. It includes the delayed six-step mutation, per-operation save/load instrumentation, and 188-button audit. This report edit is documentation-only; it does not change application or test code.
- Historical [Validate app #348](https://github.com/Fanoun/Ameer-os/actions/runs/46400634695) passed on the pre-split SHA and is not used as evidence for the current PR-A head.
- [Invariant stress run #12](https://github.com/Fanoun/Ameer-os/actions/runs/46398814660) **failed**, not passed or still running. It ran 500 seeds with the prior default 80 operations per seed and ended with Node/V8 heap exhaustion (about 4 GB heap), exit code 134, after roughly 53 minutes. No minimized failing-seed fixture was produced or uploaded. This is a resource failure, not evidence of an invariant defect.
- The current `.github/workflows/invariant-stress.yml` is configured for one manual/nightly 500 × 20 run. That 500 × 20 configuration has not yet produced a verified successful run.
- PR-A's current-head CI must pass after the report update before merge. Worker Build remains outside PR-A. GitHub Pages' Jekyll build is a separate deployment pipeline.

## 8. Not verified / still open
- ZIP filenames and per-archive age/duplicate classification are not recorded. The current scan reports only an aggregate of 57 text files plus archive text entries, eight credential-pattern classes, and zero findings.

- Successful completion of the new 500 × 20 stress run.
- Exact Cloudflare first-failing commit, build error, Root directory, Build command, Deploy command, and automatic deployment target.
- Owner's real localStorage data opening correctly on iPhone.
- Full reload and seven quick-add actions on the owner's iPhone.
- Production GitHub Pages deployment on the eventual merge SHA.
- PR-A CI after this report-only commit.

**PR-A is PR #90 and remains Draft / unmerged. PR #84 and PR #89 are superseded and must not be merged.** No `onclick` migration has started.