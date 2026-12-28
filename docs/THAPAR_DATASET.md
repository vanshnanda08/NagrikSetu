# Sample data around Thapar Institute

The demo shows invented complaints near Thapar Institute, Patiala. This page says
what they are, how to refresh them safely, how to go back, and when the tool refuses.
Current version: `thapar-demo-v3`, for database migration V13. **It was applied to the
deployed database on 28 December 2026** ([what happened](#applied-on-28-december-2026)).
It replaced version 2, described under [History](#history-version-2-november-2026).

## What is in it

60 complaints from 75 reports, spread over the last 12 weeks.

| Status | Complaints | | Category | Complaints | Reports |
|---|---:|---|---|---:|---:|
| Closed | 30 | | Pothole | 10 | 15 |
| Resolved | 6 | | Blocked drain | 9 | 11 |
| In progress | 5 | | Garbage | 9 | 9 |
| Assigned | 4 | | Streetlight | 6 | 8 |
| Waiting for citizens | 4 | | Water leak | 6 | 6 |
| Seen | 3 | | Illegal dumping | 5 | 7 |
| New | 3 | | Road damage | 5 | 7 |
| Reopened | 2 | | Signage | 4 | 5 |
| Rejected | 3 (one was merged) | | Stray animal | 3 | 4 |
| | | | Open manhole | 3 | 3 |

Four or five complaints (7 to 8%) are overdue on the day it is applied, 12 hold several reports, three were handed to another
worker, and one streetlight group waits for a supervisor's check. More than half of the
complaints began in the last three weeks, because open work that is older would be overdue.

- Every report text starts with `[Sample data]`, and every staff note ends with it.
  Ticket numbers look like `CT-2026-D300012`. Real tickets have digits only, so the two never clash.
- The 12 existing sample citizens and the municipal demo accounts are used. No account is
  added or changed, and no password is needed or stored.
- It uses the photos already hosted, listed in `scripts/data/thapar-demo-v2-assets.json`. They are
  labelled drawings, not photographs. Each report has its own. The 19 repair drawings serve
  41 repairs, two or three times each. Only the first use stores the photo's fingerprint;
  otherwise the check for reused proof would send the others to review.
- Nothing is typed in as a result. `scripts/thapar_dataset_plan.py` lists only what people do.
  The real application plays it on a clock that starts 12 weeks ago and works out grouping,
  priority, deadlines, escalation, timeouts, closing and notifications. The dashboard then
  counts these rows like any others.
- One kind of row is added that the live service does not write: a first history entry, "Reported".

**It stays current.** The prepared file describes one morning at 08:00 in India. Applying it
moves every time by the same number of whole days, up to the latest 08:00 that has passed. So
nothing is in the future, and the newest activity is at most about a day and a half old.
Ticket numbers take the year of the complaint's first report.

**It then ages like real data**, because the scheduler keeps running. Figures measured by
running the application's own scheduler over a local copy, sample data plus three real complaints:

| After applying | Overdue | Resolved or closed | Waiting for citizens |
|---|---:|---:|---:|
| Same day | 5 | 36 | 4 |
| 1 day | 6 | 37 | 3 |
| 3 days | 8 | 40 | 0 |
| 1 week | 17 | 40 | 0 |
| 2 weeks | 19 | 40 | 0 |

Apply it again shortly before showing the project; a second run replaces the first.

## Refresh the deployed data

Needs Python 3.9 or later with `psycopg[binary]` 3 (tested with 3.2.13), and Docker for the backup.
Credentials are read from `backend/.env.seed`; use `--env-file` for another file.

1. Deploy the version with migrations V12 and V13 and check that the site works.
2. Make a backup: `./scripts/backup.sh`. The tool refuses without one from the last 24 hours.
3. Try it on a copy. Restore the backup into a local database (`scripts/restore.sh`), write a
   small file with the three `DATABASE_…` values for it (add `?sslmode=disable` to the URL), then:
   ```bash
   python scripts/refresh_thapar_dataset.py rehearse --env-file copy.env
   ```
   This tries all refusals, a failure half way, two runs and a run ten days later, and undoes everything.
   If it is refused because of the real data, do what the message says on the copy first. Add
   `--discard-staff-actions` here too if you will use it in step 5.
4. Look, without changing anything. `wouldKeep` lists the real tickets that stay:
   ```bash
   python scripts/refresh_thapar_dataset.py check
   ```
5. Apply, giving the backup from step 2:
   ```bash
   python scripts/refresh_thapar_dataset.py apply --apply-deployed --backup backups/<file>.dump.gz
   ```
   One transaction: any error leaves the database as it was. The site can stay up; saving a
   report waits for a moment. Before anything changes, the tool compares the wards of the
   database with those of the public API, so that the wrong database is not used.
6. `python scripts/refresh_thapar_dataset.py verify`, then open the dashboard and a few complaints.
   Links to older sample tickets stop working; update them in `docs/DEMO-RUNBOOK.md`.

## Go back

`apply` saves the removed rows next to the backup as `removed-samples-<time>.json`. This puts them back exactly:

```bash
python scripts/refresh_thapar_dataset.py undo --apply-deployed \
  --removed backups/removed-samples-<time>.json --backup backups/<file>.dump.gz
```

Keep that file private, like the backup. Do not restore a whole backup over the live database
for this: it would delete everything reported since.

## Real complaints, and when it refuses

**Real complaints stay.** The two QA tickets, the "TEST" report and anything else reported on
the site are kept, byte for byte. The tool compares every other row in the database before and
after, inside the transaction. Real complaints also count in the dashboard, so its totals are
a little higher than the table above. If a real complaint lies close to a new sample of the same
category, the tool only says so.

**Tried on a copy of the deployed database** (backup of 27 December 2026). It holds 12 real tickets, not three.
The tool refused at first, for two reasons to settle on the live site before applying:

- `CT-2026-D000033` also holds a real report from 26 November. Sign in as the water department's
  supervisor or the administrator and split that report into its own ticket.
- A staff account worked on `CT-2026-D000048` on 25 November. Add `--discard-staff-actions` if that was a demonstration.

After that it applied, and all 13 real tickets stayed identical. The dashboard then showed 11 overdue
(5 samples and 6 real complaints), 40 resolved, 83% fixed on time and a median of 2.1 days.

**The TEST report** is safe if it has a ticket of its own, such as `CT-2026-000920`. If it was
sent close to a sample complaint of the same category, the site adds it to that sample ticket, as
it would for any citizen. The tool then refuses and names the ticket. Sign in as the department's
supervisor, open the ticket, split the TEST report into its own ticket, and run the tool again with
`--discard-staff-actions`. Splitting is possible until a repair is waiting for citizens. It is
easiest to send the TEST report from a place without sample complaints.

It refuses, and changes nothing, if:

| Found | What to do |
|---|---|
| A real report in a sample complaint | Split it off, as above |
| A vote, message or follow by somebody who is not a sample citizen | A follower can unfollow; decide about the rest by hand |
| A sample and a real complaint merged together | Decide by hand |
| A handover, status change, grouping decision, message or hidden text by a staff account, made after the samples were loaded | If it was only a demonstration, add `--discard-staff-actions`; the tool lists what goes |
| Something marked as sample data that is not, or a sample ticket number on something else | Check it by hand |
| Another migration version, or a failed migration | Deploy the matching version |
| Changed categories, wards, departments or municipal accounts; a sample citizen missing or switched off | Restore the setting, or build the data again |

These traces of normal use are removed without asking, together with their sample complaint:
votes, messages and follows by the 12 sample citizens, escalations and closings by the
scheduler, and notifications about sample complaints.

## Change the sample data

Edit `scripts/thapar_dataset_plan.py`, then build in an empty local PostGIS database that has the
extensions `postgis`, `pgcrypto` and `btree_gist`. This needs a JDK and the backend jar, downloads the
listed photos to check them, and takes about a minute. The same plan always gives the same file.

```bash
python scripts/refresh_thapar_dataset.py build --env-file empty.env --jar backend/target/civictrack-backend-0.1.0-SNAPSHOT.jar
```

| File in `scripts/` | Purpose |
|---|---|
| `refresh_thapar_dataset.py` | All commands, refusal rules and 31 consistency checks |
| `thapar_dataset_plan.py` | The scenario: who, what, where, when |
| `ThaparSampleDriver.java` | Plays the plan through the application's own services, locally |
| `data/thapar-demo-v3.json` | The prepared rows that `apply` uses |
| `data/thapar-demo-v2-assets.json` | The hosted sample photos |

## Tested on 26 December 2026

On a local PostGIS 17 database with the old 50 samples (built by the version 2 generator and aged to
the day), two QA complaints and one TEST report:

- Full replacement, a second run with the same 60/75 and no duplicates, and `undo`, after which a full
  data export was identical to the one before.
- A failure in the middle of writing: the full data export was identical before and after.
- 13 refusal cases in `rehearse`, and through the running site: a TEST report grouped into a sample was
  refused, split off, and kept by the next run.
- Applying ten days later, across the new year; leftover version 1 samples.
- The real API on the result: all 60 complaints with their reports and histories, dashboard, work lists,
  and a sample citizen's vote. Scheduled jobs ran without errors.

Not tested: the deployed database, the comparison with the public API, and the pages in a browser.

## Applied on 28 December 2026

The owner first split the real report out of `CT-2026-D000033` (it is now `CT-2026-000930`)
and confirmed that the staff work on `CT-2026-D000048` was a test, so `--discard-staff-actions`
was used. A backup was made and self-tested, and the same steps had been rehearsed on a copy,
including `undo`, which restored all 22 tables exactly.

`apply` removed 50 sample complaints with 90 reports and added 60 with 75. All 13 real
complaints were kept, and `verify` passed all 31 checks. On the live dashboard, straight after:

| | Before | After |
|---|---:|---:|
| Currently overdue | 34 | 11 |
| Resolved | 22 | 40 |
| Fixed on time | 41% | 83% |
| Median resolution time | 11.7 days | 2.1 days |

The dashboard, list, map and three complaints opened without errors. Staff screens were not
opened on the live site.

## History: version 2, November 2026

The record below is kept for reference. The commands and scripts of that version were replaced by
the ones above; the generator class `ThaparDatasetGenerator` is still in the backend but no longer used.

### Release follow-up — 12 November

The generator, lifecycle clock correction, tests, guarded refresh tooling and
documentation are committed and pushed to `main` as
[`6b94dda832ca6faeba0f242df1a3b25d6215a382`](https://github.com/vanshnanda08/NagrikSetu/commit/6b94dda832ca6faeba0f242df1a3b25d6215a382).
The user confirmed that exact revision is live in Render Events. Vercel's
GitHub commit status is successful. No dataset reimport was performed.

The release [CI run](https://github.com/vanshnanda08/NagrikSetu/actions/runs/43229835855)
completed successfully: backend (389 total, 387 passes, 2 optional skips),
frontend (115 tests, lint, types and production build), API contracts,
transition/action checks, all-role route journeys and Firefox/WebKit checks.
Both cross-browser engines passed ten responsive routes and dialog keyboard/
Escape checks without runtime errors; the role sweep had zero failing routes.
The fourth, Render job is green but its log explicitly says the optional
`RENDER_DEPLOY_HOOK_URL` secret is unset, so it did **not** trigger a deployment.
The correct Render revision was already live independently of that hook, as
confirmed by the user. The green hook job alone is not rollout evidence.

Fresh live checks passed six groups: API health; all 50 references/histories and
90 reports; ten category/map filters and dashboard/ward reads; loaded desktop
and mobile maps; normal citizen sign-in, own reports and pending verification;
notifications/private clarification, administrative denial and public-dashboard
logout. This is a focused release smoke, not a repeat of every earlier municipal
write scenario. Business data was read-only; normal authentication/session
requests were allowed. Evidence: `artifacts/thapar-release-20261112/`.
The six-group smoke was repeated successfully after CI completed; the final
run ended at 2026-11-12T13:55:15Z with zero browser runtime errors and the same
50 sample issue records/90 reports. Loaded captures:
[desktop map](../artifacts/thapar-release-20261112/public-map-1280.png),
[mobile map](../artifacts/thapar-release-20261112/public-map-390.png) and
[citizen verification](../artifacts/thapar-release-20261112/citizen-verification-1280.png).

The initial API probes timed out during a cold start; subsequent health/ward and
functional reads succeeded. The browser access host was unavailable and native
macOS capture failed, so the exact Render live revision was confirmed by the
user, not automatically read by this run. Physical-phone and deferred-email
boundaries remain unchanged.

### Applied result

The deployed database was refreshed after an application-schema backup, isolated
generation, two-build reproducibility comparison, replacement/rollback rehearsal,
and backend tests. Only the **40 positively identified Thapar v1 issues and their
40 reports/dependents** were replaced. No geographic blanket deletion, table
truncation, applied-migration edit, account reset or reference-data replacement
was used. The original standalone SQL was not run.

The replacement contains **50 issue records and 90 individual reports**. An issue
is the clustered work item; a report is a person's observation. There are **49
populated issues and one retained merged-away issue reference**, whose report was
moved by the real moderation service. Its rejected/redirect record remains
trackable. Membership is therefore 28 single-report issues, 11 two-report issues,
10 four-report issues, and one empty merge redirect. The slight departure from
30/10/10 preserves correct split/merge behaviour within 50 issue records.

The two unrelated QA complaints, CT-2026-000918 (NEW) and CT-2026-000919 (CLOSED),
remain. At the final audit, production held **52 issue records / 92 reports / 31
users**. All 19 original accounts remained; 12 synthetic CITIZEN accounts were
added. Existing municipal accounts/passwords/scopes, configuration, category and
ward data, and non-demo business rows were fingerprint-identical inside the
replacement transaction. Subsequent normal sign-in changes session records.

| Category | Sample issues | Status | Sample issues |
|---|---:|---|---:|
| POTHOLE | 8 | NEW | 8 |
| ROAD_DAMAGE | 6 | ACKNOWLEDGED | 5 |
| SIGNAGE | 3 | ASSIGNED | 6 |
| STREETLIGHT | 6 | IN_PROGRESS | 8 |
| GARBAGE_DUMP | 6 | PENDING_VERIFICATION | 5 |
| ILLEGAL_DUMPING | 4 | RESOLVED | 8 |
| WATER_LEAK | 5 | REOPENED | 3 |
| DRAINAGE_BLOCK | 5 | CLOSED | 5 |
| OPEN_MANHOLE | 4 | REJECTED | 2 |
| STRAY_ANIMAL | 3 | **Total** | **50** |

The two rejected records are one responsibility rejection and one merge redirect.
Closed records comprise three confirmed repairs and two reasoned administrative
early closures. Administrative closures have no invented repair timestamp and
are not repair/SLA successes. One resolved issue explicitly records timeout
without citizen verification. A four-report pending issue has one legitimate
FIXED vote, still short of quorum.

### Geography, dates and evidence

Approved random seed: **731109**. Reference clock:
**2026-11-10T20:36:11Z**. Report activity runs irregularly from
2026-08-13T14:36:11Z to 2026-11-10T16:05:11Z, approximately 89 days. Recent open
work and pending verification remain available at import time.

The planner combines seeded radial scatter with irregular concentrations around
campus approaches and nearby Patiala streets. Category placement is shuffled;
independent same-category problems are separated according to configured policy.
Nearby reports belonging to one problem use varied positions/GPS accuracy, not
repeated coordinate offsets. Actual report distances from the configured Thapar
centre (30.355833, 76.365) are **285.57–2791.19 metres**. No Ludhiana sample was
added. Every report pin and resulting centroid passed PostGIS `ST_Covers` against
the stored ward polygon. Issue counts by configured ward are NW 6, NE 11, SW 16,
SE 17. These four polygons are existing illustrative service wards, not a claim
of official municipal boundaries. Neighbourhood descriptions and pins do not
assert a surveyed road location or a real incident.

All descriptions and **109 hosted JPEGs** prominently identify synthetic
demonstration material and state that no municipal action is required. There are
90 report illustrations and 19 repair illustrations, generated by Pillow and
uploaded to the application's actual Cloudinary cloud. These are synthetic
diagrams, not photographs of real damage or repair. All 109 were decoded and
hashed by the real `PhotoEvidenceService` with evidence validation enabled;
their perceptual hashes are distinct. The final database's exact referenced URL
set equals the 109-entry catalogue: no missing, extra or unreferenced new asset.
No genuine capture/EXIF date is fabricated; `photo_captured_at` remains unset.

### Implemented scenarios and policies

The schema separates `issues`, `reports`, history, escalation, verification,
moderation, following, private messages, notifications and submission-idempotency
records. The new builder uses their existing services and the current category,
department, ward, staff-scope and dashboard policies. It does not fill a status
column to match the requested table.

`ReportSubmissionService` invokes the real clustering engine, including advisory
locking, GPS weights, adaptive category radius, confidence and extent caps.
Original decisions across 90 reports were 47 NEW_ISSUE, 39 MERGED, 2
MERGED_LOW_CONF, 1 SPLIT_LOW_CONF and 1 SPLIT_EXTENT_CAPPED. Moderation subsequently
moved two reports and marks their current decisions MANUAL; their original
decisions are preserved in the immutable moved-report audit. Current report
decisions are 47 NEW_ISSUE, 38 MERGED, 2 MERGED_LOW_CONF, 1 SPLIT_EXTENT_CAPPED,
and 2 MANUAL.

One supported split, one supported merge and one confidence confirmation have
actual moderation records. The open-manhole pair was conservatively separated
for low confidence, then reviewed and merged within its extent limit. The
pothole example actually refuses a merge at the extent cap. Unconfirmed
low-confidence/extent examples remain in grouping review.

`IssueLifecycleService`, verification/quorum services and escalation services
produce acknowledgements, scope-valid assignments, progress, repair claims,
rejected fixes/reopening, confirmations, timeout settlement, automatic closure,
reasoned administrative closure and rejection. Actions run in chronological
order with a thread-local injected historical clock in an isolated database.
Status history now uses the same transition timestamp as the issue, fixing an
uncontrolled wall-clock inconsistency. Ordinary requests retain their normal
clock, UUID and ticket sequence. Evaluation seed identities remain compatible;
dataset tickets use the separate `D` reference prefix.

There are 71 registered and 19 anonymous reports. Only eligible reporting
citizens vote, with existing uniqueness/quorum rules. The seed includes 14 votes,
16 private clarification messages, 9 followers, 83 in-app notifications and 104
recorded escalation events at import. Eleven records have actual resolution
timestamps: four on time and seven late. Pending-verification clocks are paused.
Live scheduled escalation had increased the sample event count to 109 at the
final 2026-11-10T21:43Z check. The application remains live: ages, priorities,
escalations and eventually statuses advance naturally after import.

Dashboard reads exercise reported/resolved trends, multiple backlog age bands,
ward summaries, department/staff metrics and mixed SLA outcomes. Existing
minimum-sample suppression remains: a small department cohort still displays
insufficient data rather than an invented percentile. Email delivery and
email-based password recovery remain deferred; no email service was enabled.

### Backups and credentials

Both gzip files are custom-format **application public-schema** PostgreSQL dumps,
not exports of Supabase internal schemas. Other schemas were not modified.
The first backup was fully restored in isolated PostGIS before generation.

| Backup | Local path | SHA-256 |
|---|---|---|
| Original/restored | `backups/thapar-dataset-20261111/civictrack-2026-11-10-201816.dump.gz` | `8c4b9fc72be64f3c57a3ebcba5826ed346025ca4af8b982110aaa84d93cae7bf` |
| Immediately before apply | `backups/thapar-dataset-20261110-211944-preapply/civictrack-2026-11-10-211944.dump.gz` | `b8d2f20b3b62ff515c4853fb039caaeac81fd0f18129bcf7feb5614873ae773d` |

Backups, payloads, session cookies and credentials are private/ignored by Git.
The 12 synthetic citizen logins are saved locally in
`backups/thapar-demo-v2-citizens.json`, mode 0600. No password is included here.
Do not restore a whole snapshot over a live database to undo just these samples.
Restore into an empty scratch database first, extract the identified sample
subset and review a scoped replacement that preserves later real activity.

### Checks actually completed

- Isolated production JAR packaging passed. Final full backend `mvn clean test`:
  **389 total, 387 passed, 2 optional skips, zero failures/errors**. This includes
  historical transition/history clock and deterministic identity coverage.
- Backup restore, same-seed regeneration, mixed-record protection, forced rollback
  and repeated replacement passed. The public prepare/restore entry point was
  separately exercised and produced the same JSON plan.
- Deployed SQL verification: all 23 invariant violation counts zero, including
  polygon containment, geometry/extent/weights, category/department agreement,
  chronological histories, eligibility, evidence and paused clocks. Final exact
  asset-reference, original-account and QA-preservation checks passed.
- Deployed Chrome/API review: **15 functional groups** passed, covering all 50
  public references/histories and 90 reports, ten category filters, map markers
  and zoom, tracking/administrative-closure wording, merge redirect, citizen
  verification eligibility/notifications/private messages, department-scoped
  staff/supervisor queues, real saved moderation actions and stateless split
  preview, dashboards, team metrics, configuration, audit CSV, role denials and
  sign-out. No browser runtime errors or API 5xx responses were observed.
- Five surfaces (public map, citizen verification, staff work, supervisor
  assignments, administrator audit) were captured and dimension-checked at
  1280×600, 1366×768, 1440×900, 1920×1080, 390×844 and 768×1024: **30 layouts**.
  Desktop outer-page overflow was zero; narrow layouts allow natural scrolling.
  Captures explicitly wait for real map markers, evidence images and queue data.
  This is not a new full accessibility or cross-browser certification.
- Python syntax, JavaScript syntax and `git diff --check` passed. No frontend app
  source changed, so frontend lint/type/unit/build were not rerun for this task.

Generation exercised real mutating services in isolation. Deployed checks used
ordinary authentication and read-only business requests/stateless moderation
previews; they did not vote, reassign or close the freshly imported examples.
Physical phone camera/GPS, future emails and unrelated stress benchmarks were
not rerun. At the 11 November import, backend source/tool changes were still
uncommitted and no code deployment was made; the subsequent publication is
recorded in the 12 November release follow-up above.

Detailed evidence is under `artifacts/thapar-dataset-20261111/` (local, ignored):
`deployed-replacement.json`, `deployed-verification.json`,
`deployed-final-audit.json`, `reproducibility.json`, `replacement-rehearsal.json`,
`backend-tests-final.json`, `deployed-ui/browser-checks.json` and
`loaded-ui/browser-checks.json`. Initial capture timing was tightened after
spotting asynchronous map/queue loading; use the final `loaded-ui/` captures.

Representative screenshots:

- [Public map, 1280×600](../artifacts/thapar-dataset-20261111/loaded-ui/map-1280x600.png)
- [Citizen verification, 1280×600](../artifacts/thapar-dataset-20261111/loaded-ui/verification-1280x600.png)
- [Staff work, mobile](../artifacts/thapar-dataset-20261111/loaded-ui/staff-390x844.png)
- [Supervisor assignments, 1366×768](../artifacts/thapar-dataset-20261111/loaded-ui/supervisor-1366x768.png)
- [Administrator audit, 1440×900](../artifacts/thapar-dataset-20261111/loaded-ui/admin-1440x900.png)
