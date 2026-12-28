# What changed on this branch

This compares the branch `frontend-review` with `main` (commit `94891bf`). It was written from the git diff. The bug numbers (H1, M3, L7 and so on) are the ones in [FRONTEND-REVIEW.md](FRONTEND-REVIEW.md).

**To undo something:** each part below names a commit. Run `git revert <commit>`. Later commits often touch the same files, so expect to settle some conflicts, and run the tests afterwards.

## Removed without approval

Nothing is missing now.

One thing had been removed by mistake: the **department name in the dashboard's Overdue list**. This comparison found it, and commit `578205a` put it back.

## Improved

| Page | Before | Now | Why |
|---|---|---|---|
| Dashboard | Eight equal number boxes, a dropdown to reach the lists, and a graph first | Four main figures, tabs, and the newest complaints beside a map. "Report a problem" is in the menu on a laptop and also on the page on a phone. Citizens first see their own reports and any repair waiting for their answer. | The important things come first, and nothing hides in a dropdown |
| Dashboard trend | 90 daily points | One bar per week, with unfinished weeks labelled | Easier to read |
| Complaint page | Three equal boxes with small photos and grouping measurements | Large Before and After photos, a progress track made only from recorded steps, and tabs for all reports, history, details and questions. It fits one laptop window. | Shows what happened from report to repair, without scrolling |
| How reports were grouped | Words such as "extent", "cap" and "merge radius in force" | Plain sentences with the same numbers. The technical terms open under "How this works". | A citizen can follow it, and the detail is still there for an interview |
| Report form | The place sent was shown only as text, and nothing said what would be public | A map shows the place that will be sent, a note says what will be public, and Send stays in view on a laptop | Fewer wrong locations and no privacy surprises |
| Saved reports (offline) | Called the "outbox", with messages such as "Failed to fetch" | Plain messages, and the reason a report has not been sent | People know what to do next |
| After sending a report | Counted reports as people and could show a deadline that had passed | Counts people, explains a reopening and says when it is already late | It was wrong |
| Track a complaint | A large box | A smaller box beside the heading. It still needs no account. | Leaves room for the complaints |
| List and map | The map had no ward filter, and its note promised a shape for each status although all markers are circles | Both share one set of filters, the map moves to the chosen ward, and the note is correct | List and map now agree |
| Work page | Two links on each row, repeated help text and small controls | Click a row to open the work. The panel names who has the job, and the Assign button stays in view. | Fewer clicks |
| Needs review | Five equal buttons on each row | "Confirm grouping" and "Split or merge". The rest is in the opened complaint. | The likely choice is clear |
| Moderation | One long page. Reject took one click, and errors appeared after a successful change. | One tab for each task. Final actions ask twice, and success is stated clearly. | Less to read, fewer accidents |
| Split and merge | Far complaints could be merged without a warning | Split and merge have a tab each. A far merge shows the distance and asks for confirmation. | Prevents a wrong merge |
| Administration | Codes in the audit log, and unsaved edits lost silently | The log uses words, and you are asked before losing edits, also when you follow a link | Easier to read, safer to edit |
| Offline and "Starting the demo server" notices | See-through, and covering the page below | Solid, with room kept for them at the end of the page | You can read both |
| Ward page | One long page of figures, charts, map and lists | Tabs: Figures, Map, Trends, and Open by category | No long scroll |
| Team performance | Fitted a large window, with "SLA" as a label | Same content in smaller windows too, with "Fixed on time" | Easier to read |
| Settings and security | Technical text about tokens | Plain wording. Changing your password keeps you signed in on this device. | Written for citizens |
| Every page | Every browser tab was called "NagrikSetu" | Each page has its own title | Easier to find a tab |
| Laptop windows | Many pages scrolled inside small boxes | The main pages fit one window from 1152 x 608, the report form from 1024 x 544. Phones, small windows and large text scroll as normal pages. | Less scrolling |
| Whole site | One theme written in two files, with several button and tab styles | The same sky and glass look, with one set of buttons, tabs, text sizes and spacing | Consistent |

## Fixed

Tests that stay in the project are named. "Browser check" means it was tried in a real browser, but no lasting test was added.

### High

| Bug | What was wrong | How it was fixed | Proof | Commit |
|---|---|---|---|---|
| H1 | A report could be saved at an old location | Nothing is stored until you add a photo, category or text. An older draft asks which place to use. | `tools/report-draft.mjs`, `reportDraft.test.ts` | `8720d32` |
| H2 | A blank form blocked the next person | A blank form has no owner | `tools/report-draft.mjs` | `127d5a8` |
| H3 | A report was sent anonymously although you had signed in | A clear refusal releases the draft, so signing in makes it yours | `tools/report-draft.mjs` | `caab31f` |
| H4 | "What is still wrong?" never reached staff | Staff who may work on the complaint see the note, without the citizen's name | `VerificationLoopIT` | `f9e7b63` |
| H5 | Escalation took the job from the crew | The senior person is stored separately, so the crew keeps the job | `EscalationLadderIT`, `WorkflowScopeIT`, `EscalatedToMigrationIT` | `81ed4ac` |
| H6 | A quick double reload signed you out | A just-used sign-in token still works for 10 seconds. Sign-out and password changes still block it at once. | `RefreshGraceIT`, `sessionRefresh.test.ts` | `5938ce7` |
| H7 | Started work could not be given to somebody else | Supervisors can hand it over with a written reason | `IssueReassignmentIT` | `d3ab8f7` |
| H8 | "Starting the demo server" was off the screen on phones | The notice stays in view | `tools/notices.mjs` | `e6d2e43` |

### Medium

| Bug | What was wrong | How it was fixed | Proof | Commit |
|---|---|---|---|---|
| M1 | The next person on the device saw your draft | They only see that a draft exists. Deleting it needs a second click. | `tools/report-draft.mjs` | `9b59603` |
| M2 | "Try again" also sent the form | Buttons only submit when told to | Browser check | `648b307` |
| M3 | The success page counted reports as people | It counts people | Browser check | `9b59603` |
| M4 | A reopened complaint showed a passed deadline with no explanation | The page explains the reopening and says it is late | Browser check | `9b59603` |
| M5 | Saved reports took about two minutes to send | They are sent as soon as the connection returns | `tools/report-draft.mjs` | `9b59603` |
| M6 | A saved report could stay stuck after sign-out | It asks you to sign in, then sends | `tools/report-draft.mjs` | `9b59603` |
| M7 | Signing out left other tabs signed in | Every tab signs out | `authChannel.test.ts` | `b738b58`, `441a9f3` |
| M8 | The "more information" notification hid the question | The link opens the right tab | Browser check | `b738b58` |
| M9 | Changing your password signed you out without saying so | You stay signed in here, and other devices are signed out | Browser check | `b738b58` |
| M10 | Another crew member could start a reopened job but not finish it | Reopened work stays with its owner, or is handed over | `IssueReassignmentIT`, `transitions.test.ts` | `76c0297` |
| M11 | Assigning gave no message | It says who has the job | Browser check | `040ddd1` |
| M12 | Crew were not told about new work | They get a notification | `IssueReassignmentIT` | `76c0297` |
| M13 | Reject needed only one click | It asks for confirmation | Browser check | `040ddd1` |
| M14 | Complaints 1.1 km apart merged without a warning | The server refuses until you confirm | `ModerationIT` | `76c0297` |
| M15 | A successful category change showed red errors | It shows one clear success page | Browser check | `040ddd1` |
| M16 | Unsaved settings edits vanished | You are asked first, also when you follow a link | Browser check | `040ddd1`, `578205a` |
| M17 | The audit log showed codes | It uses words | `audit.test.ts` | `040ddd1` |
| M18 | "Show all 20" when 78 were overdue | It says how many are shown and links to the rest | Browser check | `278ac5e`, `1401a6e` |
| M19 | Filter words differed from row words | Both use the same words | `issueFilters.test.ts` | `ae52e26` |
| M20 | The map ignored the ward filter | It uses the filter and moves to the ward | `issueFilters.test.ts` | `ae52e26`, `578205a` |
| M21 | The map slid by itself when zoomed far out | It stays still | Browser check | `ae52e26` |
| M22 | Map markers lost keyboard focus every 15 seconds | Markers are kept between refreshes | Browser check | `648b307` |
| M23 | Changing a filter offline opened the browser's error page | The app stays open and explains | Browser check | `ae52e26` |
| M24 | Accessibility: status read twice, focus lost, menu skipped, buttons inside an image | All four corrected | Browser check | `bb542fb`, `648b307`, `b738b58` |

### Found in the release check

| What was wrong | How it was fixed | Proof | Commit |
|---|---|---|---|
| After an escalation, time spent waiting for citizens was counted twice, so a reopened complaint got too much time. This fault is older than this branch. | It is counted once | `EscalationLadderIT` | `624cee1` |
| Closing a browser tab filled the server log with errors. Also older. | It is no longer logged as an error | `ClientDisconnectTest` | `491db33` |
| The map on a complaint jumped out and covered the page when the window got smaller | It stays in its panel | Browser check | `098d24e` |
| Facts and links overlapped on a complaint for administrators and supervisors in a short window | The panel makes room | Browser check | `098d24e` |
| A long report text stretched the photo out of view | The photo stays whole and in view | Browser check | `098d24e` |
| A resolved complaint without a repair photo said "has not sent a repair photo yet" | It says "did not send" | Browser check | `098d24e` |
| Administration showed ids in the change history | It shows names | Browser check | `098d24e` |
| Saved reports could keep saying "Waiting to send" after the report was sent, until you reloaded. Older than this branch. | The page hears about it, also on a first visit or after a forced refresh | `tools/report-draft.mjs` | `82cc417` |
| Local demo mode could stage its overdue complaint on one that had already escalated, which then failed again and again in the log. The deployed site does not use this mode. | It picks a complaint that has not escalated | `DemoScenarioBootstrapIT` | `81ed4ac` |

### Low

Fixed: L1, L3, L7, L8, L11, L15, L17, L18, L19, L21, L24, L25 and L26. L6 is gone because the wrong sentence was removed. L2 is partly fixed. All were browser checks.

## Added

- **Hand over started work** to another crew member, with a reason. Commit `d3ab8f7`.
- **A notification for new work.** Commit `76c0297`.
- **The reporter's note** in the staff work panel. Commit `f9e7b63`.
- **A message while the demo server wakes up**, which tries again by itself. Commit `a7fd2d7`.
- **A map on the dashboard and on the report form.** Commit `96ee9de`.
- **A progress track** on the complaint page. Commit `91e1d95`.
- **"Your reports"** on the citizen dashboard. Commit `1401a6e`.
- **"Shown publicly"** beside staff note boxes that citizens can read. Commit `278ac5e`.
- **Dropping a photo** onto the report form on a computer. Commit `96ee9de`.
- **Two new checks** that run in CI: `tools/notices.mjs` and `tools/report-draft.mjs`.
- **New sample data, prepared but not applied to the live site:** 60 labelled complaints over 12 weeks, and a tool that replaces only the old samples. See [THAPAR_DATASET.md](THAPAR_DATASET.md).
- **Release steps** in [RELEASE.md](RELEASE.md). Commit `1284600`.
- **README:** a short list of highlights, the team, and a note that the demo can take a minute or two to wake.

## Removed or hidden

Everything here was approved, apart from the small wording items marked with a star. The starred ones were found by this comparison; nothing you can do was lost.

| What | Why | Can you still reach it? | Commit to revert |
|---|---|---|---|
| Daily points in the dashboard trend | Weekly bars are easier to read | Only as weekly totals | `1401a6e` |
| "Report a problem" button on the dashboard, in windows 768 px wide or more | It is already in the menu | Yes, in the menu. Phones keep the button on the page. | `7afe8a8` |
| "Forgot password?" on the sign-in window | It led to "not available" | Yes, `/forgot-password` still opens | `b738b58` |
| "Sign in to be asked whether this gets fixed" after an anonymous report | The promise could not be kept | No. The page now suggests keeping the ticket number. | `9b59603` |
| "Clock paused" and how long it was paused | Confusing | No. It says "Waiting for reporters". | `bb542fb` |
| Second "Overdue" badge | It said the same thing twice | "Overdue by…" stays | `bb542fb` |
| "Updates automatically every 15 seconds" | Repeated on every work page | No. The page still refreshes. | `278ac5e` |
| The single "My work" tab for crew | There was nothing to switch to | The page is the same | `278ac5e` |
| "Refreshes every minute" on the staff overview * | It was wrong: it refreshes every 15 seconds | No. "Updated at…" stays. | `278ac5e` |
| "Back to reporting" on Saved reports * | The menu already has Report | Yes, through the menu | `9b59603` |
| "Discard draft" on an empty form | Nothing to discard | It appears once there is a draft | `278ac5e` |
| The IBM Plex Sans font | Loaded but never used | No | `bb542fb` |
| `categoryGlyphs.tsx` | Nothing used it | No | `f0c64ad` |
| `committed-light.css` | The theme was written twice | Its rules are in `civic-interface.css` and `sky-theme.css` | `bb542fb` |

**No longer in the repository:** the Word documents in `prompts/`, one page of exam notes and the first month's report. They are not part of the project. Older commits still contain them.

## Moved

| What | Old place | New place |
|---|---|---|
| Most overdue ward, most overdue department, reopen rate, resolved without confirmation | Dashboard boxes | Dashboard, "More figures" |
| How the figures are worked out | Text on the dashboard | Dashboard, "About these figures" |
| Overdue, Most reported, Trends, Wards | Dashboard dropdown | Dashboard tabs |
| Department totals for staff | Boxes on the staff overview | "Department figures" |
| Centre point, report span, grouping limit, GPS uncertainty | Complaint page | "How these reports were grouped", under "How this works" |
| Older history steps | Complaint page | Same page, "Earlier steps" |
| Every report's text and photo | Lists on the complaint page | Same page, "All reports" tab |
| Map, deadline and reporters | Box on the complaint page | Same page, "Details" tab |
| Rules for confirming a repair | Two paragraphs on the page | Same page, "How this is decided" |
| Ward charts, map, repeat places and categories | One long ward page | Ward page tabs |
| Moderation forms, public descriptions and history | One long page | Moderation page tabs |
| Most review buttons | Each row in Needs review | The opened complaint |

## Backend and database

- **Changes to the database.** They run by themselves when the new server starts.
  - `V12__escalated_to.sql` adds `issues.escalated_to`. It also **changes existing rows**: complaints that were already escalated go back to the crew member who had them.
  - `V13__issue_reassignments.sql` adds a table that records who handed work to whom, and why.
- **New API calls, for staff only:** `POST /issues/{id}/reassign`, `GET /issues/{id}/assignment` and `GET /issues/{id}/verification-notes`.
- **Changed API behaviour:** merging complaints that are far apart needs `confirmFar: true`. The merge preview now includes the distance. The audit log includes handovers.
- **Sign-in:** a just-used token is accepted for 10 seconds. After that, using it again still ends the session.
- **Next.js** went from 16.4.3 to 16.5.3.
- Several other Java files changed only in their comments.

**Going back to the old version:** the old server does not know V12 and V13, and V12 changes existing rows. The safe way back is a database backup taken before the update.

Without the backup, the old server does start on the new database. We tested this on a copy: the Notifications page then fails (error 500) for anyone who has an "Assigned to you" notice. This makes it work again:

```sql
DELETE FROM notifications WHERE type = 'WORK_ASSIGNED';
```

Old faults come back too: escalation takes jobs from the crew again, and senior people outside the department cannot open complaints escalated to them.

## Every feature, one by one

The features are those in section 3 of FRONTEND-REVIEW.md.

| Feature | Mark | Note |
|---|---|---|
| **Citizen** | | |
| Register, sign in, sign out | Improved | Sign-out reaches every tab (M7). "Forgot password?" is no longer in the window. |
| Staying signed in | Improved | H6 |
| Links that need sign-in | Same | |
| Report with photo and GPS | Improved | H1, and a map of the place to be sent |
| Report with a map pin | Improved | You can go back to GPS (L1) |
| Required fields, wrong file type, outside the area | Improved | Clearer wording |
| Failed photo upload and retry | Improved | M2 |
| Automatic grouping | Same | The rules did not change |
| Success page | Improved | M3, M4 |
| Anonymous report and ticket number | Improved | The false promise is gone (L3) |
| Tracking by number | Moved | Beside the heading. L4 remains. |
| Drafts | Improved | H1, H2, H3, M1 |
| Offline outbox | Improved | Now called Saved reports (M5, M6) |
| My reports | Improved | Also on the dashboard |
| Voting on repairs | Improved | Staff see the reason (H4) |
| Following | Same | |
| Private messages | Same | |
| Notifications | Improved | M8 |
| Profile and email preferences | Improved | Plainer wording. L5 remains. |
| Password and devices | Improved | M9 |
| Forgotten password | Moved | The page stays, the link is gone |
| **Staff and supervisor** | | |
| Staff work queue | Improved | The whole row opens the work |
| Department overview | Improved | Department totals moved to "Department figures" |
| Assignment queue and bulk acknowledge | Improved | One "Details" link on each row |
| Acknowledge | Same | |
| Assign | Improved | H7, M11, M12 |
| Start work | Improved | M10 |
| Repair proof | Same | |
| Reject | Improved | M13 |
| Needs review and confirm grouping | Improved | Fewer buttons on each row |
| Split | Improved | Appears only when it can be used (L7) |
| Merge | Improved | M14, L8 |
| Change category | Improved | M15 |
| Change ward | Same | Wording and place on the page |
| Hide report text | Moved | Now a tab on the moderation page |
| Private messages | Same | |
| Team performance | Improved | Fits smaller laptops, and "SLA" became "on time" |
| Role permissions | Same | The new calls are for staff only |
| **Administrator and public** | | |
| Configuration | Improved | M16, L11 |
| Audit log | Improved | M17, and it lists handovers |
| CSV export | Improved | It also lists handovers |
| Closing complaints | Same | |
| Dashboard numbers and charts | Moved | All eight figures remain, four of them in "More figures". The trend is weekly. |
| Overdue list | Improved | M18 |
| Live updates | Same | |
| Issue list, filters, sorting, paging | Improved | M19, M23 |
| Map | Improved | M20, M21, M22 |
| Complaint details, photos, grouping page | Improved | Measurements moved to the grouping page |
| Ward pages | Improved | Same content, now in tabs |
| Old links | Same | |
| Private data shown to guests | Same | Positions stay public, as decided. The report form now says so. |
| **Deadlines and automatic jobs** | | |
| Escalation when a deadline passes | Improved | H5 |
| Vote timeout | Same | |
| Automatic closing | Same | |

## Not fixed or not tested

**Low bugs that remain:** L4, L5, L9, L10, L12, L13, L14, L16, L20, L22, L23, L27, L28, and part of L2 (messages written by the server).

**Found in the final check and left as they are:**

- Unsaved edits in Administration are still lost if you press the browser's Back button or sign out. Links, tabs and closing the page do ask.
- Administration also asks when you have typed the old value back in.
- On the maps, pins that overlap are hard to tap one by one. The map page has a list that does the same job.
- In windows shorter than about 630 px, a few staff panels still scroll a little.
- **An escalation does not send a notification.** The senior person finds the complaint in their work list. This was never built.
- While you are offline, the notice covers the last line or two of the dashboard in short laptop windows (about 630 px high) until you scroll.
- A supervisor of another department still sees the Reject, Split and Merge forms. The server refuses them.
- After the next escalation, the previous senior person from another department can no longer open the complaint.

**Faults that the last checks found, now fixed:** the list of reports could disappear on the grouping page, and the sign-in window sometimes stayed open after a correct sign-in. The second one came in with the M7 fix.

**Not tested:**

- Real photo uploads to Cloudinary, and the server's check that a photo really exists. Both were replaced by local stand-ins.
- The live site and its hosting. The database was tested only as a local copy.
- Email delivery.
- Real phones, and speech from a screen reader.
- Slow networks, heavy load, and how long V12 takes on a large database. It took under a second on 119 complaints.
- Removing the last administrator (on purpose).

**Tested at the end:**

- 438 backend tests ran and none failed. 2 of them are optional speed tests, which are skipped.
- 178 frontend tests, lint, type check and build.
- All seven checks in `tools/` that CI runs.
- Two full rounds by separate test agents: every main journey, 334 forbidden API calls (all refused), and 836 combinations of page and window size.
- A last recheck of the fixes, with one full journey on the new sample data and 84 page and size combinations. It found the demo mode fault, now fixed, and the offline notice limit above.
- V12 and V13 on 19 kinds of old complaint, on local copies only.
- V12, V13 and the new sample data on a local copy of the deployed database, restored from a backup of 27 December 2026. The migrations took under a second and changed nothing else.

## After the release (branch `fix/post-release`, 28 December 2026)

Four testers went through the released version (`419c6b0`). These faults were reproduced and fixed.

| Where | Was | Now |
|---|---|---|
| Report form | A refused photo upload was saved as if the phone were offline, and the form was emptied | The form stays, says the photo could not be uploaded and can be sent again |
| Saved reports | A photo the service refused was retried forever | It stops and says so |
| Report form | Offline, "Loading categories…" never ended. In a short window an error could be out of sight. | Both are shown |
| Moderation, split and merge | Offered to supervisors of other departments, and on finished complaints, where the server refuses | Not offered |
| Dashboard | No "Report a problem" button on a tablet | Shown below 1024 px |
| Map panel | Staff words in public history, a merged complaint read "0 people", a missing photo pushed the panel sideways | Public words, a link to the joined complaint, the box fits |
| Grouping page | The first report showed a distance from its own group | "First report" |
| Long text | An unbroken landmark widened the whole page on a phone | It wraps |
| Audit log | No whole entry visible in a 1152 x 608 window; notes read "SLA_BREACH · 0 h overdue" | Entries are visible; "Deadline passed · 2 min overdue" |
| Addresses and tracking | "No issues yet" past the last page, "'ward' is not a UUID", "/" reported as a broken service | Each says what is wrong, or ignores the value |
| Messages | Internal status codes, raw coordinates, "a image/jpeg", "within 1 hours", "near near" | Plain wording |
| Profile | A phone number with spaces was refused | Accepted |

**Server:** one new read-only address, `GET /api/v1/issues/{id}/access`, answers whether the caller may work on a complaint.
It uses the same rule as every action. No database change.

**Checks:** `npm run post-release` in `tools/` (also in CI), and unit and integration tests for the rules.

**Added after that, the same day:**

| Where | Was | Now |
|---|---|---|
| Dashboard | A tracked complaint pushed the page past a laptop window | The result lies over the page and can be closed |
| Offline | A menu page not opened before showed the browser's error page | Menu pages, the problem types and the map code are fetched ahead, so menu pages open (their data, and other pages, still need a connection) |
| Handover | Only the new person was told | The previous person is told too |
| Maps | If the map's code could not be fetched, the whole page said "Something went wrong" | A note stands where the map would be, and the rest of the page works |
| Wording | Field names in messages, no waiting time for too many tries, "Try again" on a refusal, a server error called a lost connection, a ticket number in the address called unknown | Fixed; the closure box also says how many characters are still needed |
