# NagrikSetu frontend review

Tested on 26 December 2026, on the `frontend-review` branch, before any improvement work.

This document lists what works, what is broken, what to remove, and the design to build next. No application code was changed during testing.

## 1. Summary

- The main journey works: a citizen reports, a supervisor assigns, staff submit proof, citizens confirm, an administrator closes.
- Role permissions hold. Nine kinds of user were tried against every protected action, and nobody could do something they should not.
- There are no critical bugs. There are **8 high**, **24 medium** and **28 low** ones.
- The four worst ones break a promise the app makes to its users:
  - A report can be saved in the wrong place (H1).
  - A report can be sent anonymously although the person is signed in (H3).
  - The "what is still wrong?" note never reaches the department (H4).
  - When a deadline passes, the crew member loses the job they are working on (H5).
- The visual base is good, but it is held back by repeated text, technical words, and two sets of styles that override each other.

## 2. How it was tested

| Item | Detail |
|---|---|
| Where | Only on one Mac, with a new disposable PostGIS database in Docker. No live site, Render or Supabase. |
| Data | 250 generated sample reports, plus separate accounts and complaints for each tester |
| Browser | Chromium through Playwright. The project's own check also ran 10 pages each in Firefox and WebKit. |
| Widths | 390, 768 and 1440 px |
| Photos | A local stand-in answered all uploads, so nothing went to Cloudinary |
| Who | Five testers worked in parallel. The failures were then reproduced a second time with separate scripts. |

Automated checks before testing:

| Check | Result |
|---|---|
| Backend unit tests | 79 passed |
| Backend integration tests on real PostGIS | 325 run, 0 failed, 2 skipped (benchmarks that only run on request) |
| Frontend type check, lint and production build | Passed |
| Frontend tests | 130 passed |
| `tools/` checks: contract, transitions, uiwalk, sweep, browsers | Passed |

The bug tables show how each bug was checked:

- **R**: reproduced a second time in the running app.
- **C**: seen once by a tester, and confirmed by reading the code or a screenshot.
- **T**: seen by one tester only.

## 3. Results for every feature

### Citizen

| Feature | Result | Notes |
|---|---|---|
| Register, sign in, sign out | Pass | Wrong password, duplicate email and short password are all handled |
| Staying signed in | **Fail** | A quick double reload signs you out (H6). Other tabs stay signed in after sign-out (M7). |
| Links that need sign-in | Pass | You return to the right page |
| Report with photo and GPS | Pass | A double click sends only one report |
| Report with a map pin | Pass | Also works when location is refused or imprecise. There is no way back to GPS (L1). |
| Required fields, wrong file type, outside the area | Pass | Some wording is poor (L2) |
| Failed photo upload and retry | Pass | |
| Automatic grouping | Pass | A report 7 m away joined the same ticket and the citizen was told so |
| Success page | **Fail** | Wrong person count (M3), wrong deadline after a reopening (M4) |
| Anonymous report and ticket number | Pass | The sign-in link makes a promise it cannot keep (L3) |
| Tracking by number | Pass | One badly formatted case shows the wrong message (L4) |
| Drafts | **Fail** | Drafts survive a reload, but see H1, H2, H3 and M1 |
| Offline outbox | **Fail** | Sends exactly once, but takes about two minutes after reconnecting (M5) and can get stuck (M6) |
| My reports | Pass | |
| Voting on repairs | **Fail** | Voting, quorum, double votes and reopening all work. The written reason never reaches staff (H4). |
| Following | Pass | |
| Private messages | Pass | Other citizens are refused |
| Notifications | **Fail** | Counts and "mark read" work. The "more information" link hides the question (M8). |
| Profile and email preferences | Pass | Phone numbers with spaces are refused with an unclear message (L5) |
| Password and devices | **Fail** | The change works, but signs you out of this device without saying so (M9) |
| Forgotten password | Pass | It is a notice only, because email recovery is not built. It is still linked from sign-in (section 5). |

### Staff and supervisor

| Feature | Result | Notes |
|---|---|---|
| Staff work queue | Pass | Filters, sorting, links and "Back to queue" match the API |
| Department overview | Pass | Says "every minute" but refreshes every 15 seconds (L6) |
| Assignment queue and bulk acknowledge | Pass | Counts match the API. Partial failures are explained. |
| Acknowledge | Pass | Tested by bulk action and API. The single button was not clicked. |
| Assign | **Fail** | It works once. It cannot be corrected (H7), gives no feedback (M11), and the crew is not told (M12). |
| Start work | **Fail** | Works normally. A reopened job can get stuck (M10). |
| Repair proof | Pass | Missing photo, short note, failed upload and retry all handled |
| Reject | **Fail** | Works, but there is no confirmation for a final action (M13) |
| Needs review and confirm grouping | Pass | Reused repair photos are flagged correctly |
| Split | Pass | The tool still appears when it cannot be used (L7) |
| Merge | **Fail** | Works for nearby complaints. Accepts complaints more than 1 km apart with no warning (M14). |
| Change category | **Fail** | Works, but shows red errors after success when the complaint leaves the department (M15) |
| Change ward | Pass | Distant wards are refused |
| Hide report text | Pass | Hidden from the page and the public API |
| Private messages | Pass | |
| Team performance | Pass | Matches the API |
| Role permissions | Pass | Screens and API. Every wrong-order action was refused. |

### Administrator and public

| Feature | Result | Notes |
|---|---|---|
| Configuration | **Fail** | Saving, refusals and history work. Unsaved edits vanish silently (M16). |
| Audit log | Pass | Filters and paging match the API. Shows raw codes (M17). |
| CSV export | Pass | Same rows as the screen. Formula-like cells are made safe. |
| Closing complaints | Pass | Early closure is clearly shown as "not a verified repair" |
| Dashboard numbers and charts | Pass | All eight figures match the API. Charts work by keyboard and as a table. |
| Overdue list | **Fail** | Shows 20 and calls that "all" (M18) |
| Live updates | Pass | The page refreshed 0.2 seconds after a change |
| Issue list, filters, sorting, paging | Pass | Filter words differ from row words (M19) |
| Map | **Fail** | Ward filter ignored (M20), drifts when zoomed far out (M21), loses keyboard focus (M22) |
| Complaint details, photos, grouping page | Pass | |
| Ward pages | Pass | |
| Old links | Pass | All redirect correctly |
| Private data shown to guests | Pass | No names, emails or account IDs found. Two privacy decisions are in section 8. |

### Deadlines and automatic jobs

The CI setup switches these off, so they were tested on a second disposable database.

| Feature | Result | Notes |
|---|---|---|
| Escalation when a deadline passes | **Fail** | It fires once per level and sets a new deadline. It also takes the job from the crew (H5). |
| Vote timeout | Pass | Resolved, and marked "without verification" |
| Automatic closing | Pass | Checked by moving dates back in the database |

### Not tested

- Real Cloudinary uploads, email delivery, real phones, and speech from a screen reader.
- Safari and Firefox beyond the 10-page check.
- Removing the last administrator (code read only, on purpose).
- Real network speed. Timings were taken on a busy computer.

## 4. Bugs by severity

There are no critical bugs. "Server" means the fix also needs a Java change.

### High

| # | Bug | Cause | Where | Checked |
|---|---|---|---|---|
| H1 | **A report can be saved in the wrong place.** Open the form at A, enter nothing, leave, then report from B. It is saved at A, 2.6 km away in our test. | The form saves your GPS position as soon as it opens, then treats that as a real draft. This came in with the recent "keep draft location" change. | `report/page.tsx:76` | R |
| H2 | **A blank form blocks the next person.** If a signed-in person only opens the form and signs out, a guest on that device cannot report. | The form records its owner before anything is entered | `report/page.tsx:89` | R |
| H3 | **A report is sent anonymously although you are signed in.** It happens when a guest's first attempt is refused and they then sign in. The report is missing from My reports, with no warning. | The first attempt permanently marks the draft as anonymous | `report/page.tsx:171` | R |
| H4 | **The citizen's "What is still wrong?" note never reaches staff.** The form says "The department sees this". | The note is stored, but only shown back to the person who wrote it. Server. | `VerificationViewService.java:78` | R |
| H5 | **Escalation takes the job from the crew.** The supervisor becomes the assignee, the job leaves the crew's queue, and their repair proof is refused. | Escalation overwrites the assignee instead of only alerting the supervisor. Server. | `EscalationService.java:95` | R |
| H6 | **A quick double reload signs you out.** | Sign-in tokens work once. A cancelled reload uses one up, and the next request looks like theft. Server. | `AuthService.java:72` | R |
| H7 | **Work cannot be reassigned** once assigned or started, even by an administrator, and no screen explains this. | Only acknowledged complaints can be assigned. Server. | `TransitionPolicy.java:60` | R |
| H8 | **Phone visitors never see "Starting the demo server".** The notice sits 1,658 px down on an 844 px screen, so the first visit looks broken. The offline notice has the same fault. | A general card style cancels the notice's fixed position | `committed-light.css:127` | R |

### Medium

**Status after Step C: all 24 are fixed** (M18 in Step B, the rest in Step C). The "Where" column names the place at the time of testing. Proof: M1, M5 and M6 have checks in `tools/report-draft.mjs`; M10, M12 and M14 have Java tests (`IssueReassignmentIT`, `ModerationIT`); M10, M17 and part of M19 to M23 have unit tests (`transitions.test.ts`, `audit.test.ts`, `issueFilters.test.ts`). The others were checked once in a real browser and have no lasting test.

| # | Bug | Where | Checked |
|---|---|---|---|
| M1 | A draft's photo and text are shown to the next person who uses the device | `lib/composer.tsx` | R |
| M2 | "Try again" on the report form also submits the form | `Button.tsx` has no default type | R |
| M3 | "You are the 3 person to report this" counts reports, not people | `report/success` | R |
| M4 | Reopening a complaint shows a deadline that has already passed, and does not explain the reopening | `report/success` | R |
| M5 | After reconnecting, a saved report took 115 seconds to send, and the outbox shows "Failed to fetch" | `report-worker.js:52` | R |
| M6 | An outbox report refused after sign-out stays stuck until "Retry" is pressed | `report-worker.js` | C |
| M7 | Signing out in one tab leaves other tabs signed in | `lib/auth.tsx` | R |
| M8 | The "more information needed" notification opens the right page, but the question is hidden behind a tab | `me/notifications` | R |
| M9 | Changing your password signs you out of this device without saying so | `PasswordForm.tsx:64` | R |
| M10 | Another crew member can start a reopened job but cannot finish it. Server. | `TransitionPolicy.java:66` | R |
| M11 | Assigning gives no success message, and the work panel never names the assignee | `WorkIssuePanel.tsx` | R |
| M12 | Crew are not notified of new work. Server. | `NotificationType.java` | R |
| M13 | Reject is final and tells every reporter, but needs only one click | `supervisor/issues/[id]` | R |
| M14 | Complaints 1.1 km apart can be merged with no warning. The pin moves to a point between them. Server. | `ModerationService.java:462` | R |
| M15 | A successful category change is followed by red permission errors | `supervisor/issues/[id]` | R |
| M16 | Unsaved configuration edits vanish when another record is opened | `ConfigurationPanel.tsx:70` | R |
| M17 | The audit log shows codes such as "REOPENED → IN_PROGRESS" | `AuditPanel.tsx:209` | R |
| M18 | "Show all 20 breaching issues" appears when 78 or more are overdue | `dashboard/page.tsx:261` | R |
| M19 | The filter says "Pending verification" while rows say "Waiting to be checked" | `IssueListView.tsx:72` | R |
| M20 | The map ignores the ward filter without saying so: 41 in the list, 98 on the map | `IssueMapView.tsx` | R |
| M21 | When zoomed far out, the map slides south by itself and keeps sending requests | `IssueMapView.tsx:80` | R |
| M22 | Map markers are rebuilt every 15 seconds, so keyboard focus is lost. On the grouping map, zoom also snaps back. | `MapCanvasInner.tsx:252` | R |
| M23 | Offline, changing a filter replaces the app with the browser's error page | `IssueListView.tsx:59` | R |
| M24 | Accessibility: each status is read twice, focus is lost after a failed sign-in, Tab skips the open phone menu, and the backlog chart has buttons inside an image | `StatusRule.tsx`, `SignInDialog.tsx`, `SiteHeader.tsx`, `ColumnChart.tsx` | R |

### Low

**Status after Step C.** Fixed: L1, L3, L7, L8, L11, L15, L17, L18, L19, L21, L24, L25, L26. Partly fixed: L2 (the wording on our pages; messages written by the server are unchanged). Not fixed: L4, L5, L6, L9, L10, L12, L13, L14, L16, L20, L22, L23, L27, L28.

| # | Bug | Checked |
|---|---|---|
| L1 | After "Place the pin myself" there is no way back to GPS | R |
| L2 | Wording: "the 2 person", "within 1 hours", "displayName: must not be blank", "password: password must be…" | R |
| L3 | A guest is told to sign in "to be asked whether this gets fixed", but that report can never be linked. A stranger opening the page sees "You reported this anonymously". | R |
| L4 | Tracking a number containing "/" says the service failed | R |
| L5 | Phone numbers with spaces are refused | R |
| L6 | The staff overview says it refreshes every minute; it is every 15 seconds | C |
| L7 | The split tool appears on a complaint that cannot be split | R |
| L8 | A complaint can be previewed as merged with itself (the server then refuses) | R |
| L9 | Moderation forms appear for complaints of another department (the server refuses every action) | R |
| L10 | Ward officers are offered Team performance, which always refuses them | R |
| L11 | "Saved" stays on screen beside a new unsaved edit | R |
| L12 | Configuration history shows IDs and JSON instead of names | T |
| L13 | Audit filters are lost on reload | R |
| L14 | The closure form does not say how many more characters are needed | T |
| L15 | Bad page numbers and ward IDs in the address give technical messages | R |
| L16 | `/issues/CT-2026-…` says the ticket does not exist when it does | R |
| L17 | The map says each status has its own shape, but all markers are circles | R |
| L18 | Closing the map panel loses keyboard focus | R |
| L19 | Outside the service area, the map shows two "no issues" messages and no way back | R |
| L20 | Picking a complaint from the map's list shrinks the map and cuts the list from 98 to 53 | R |
| L21 | Every browser tab is titled "NagrikSetu" | R |
| L22 | On phones, the submit bar covers the photo button until you scroll. On a laptop, the assign controls start below the visible area. | R |
| L23 | The assignment page jumps while loading (layout shift 0.21; good is under 0.1) | R |
| L24 | Small touch targets: "Copy" 36 px, map zoom 30 px, some links 17 px | R |
| L25 | An unused 40 KB font loads on every page | R |
| L26 | The success page logs a React error when it is reloaded | R |
| L27 | Offline, opening Report says "a fault on our side" | T |
| L28 | An invalid request to the user settings API is checked before the role, so a non-administrator sees field names. No access is gained. Server. | T |

## 5. Remove or simplify

The approved rows are done, except that `viewport-layout.css` and `team-performance.css` stay separate, as decided. "Forgot password?" was removed from the sign-in window; its page still works for old links.

### On screen

| Item | Reason | Risk |
|---|---|---|
| Dashboard: show 4 main figures and put the other 4 under "More figures" | Eight equal boxes hide what matters. A phone shows eight before the chart. | Low. No figure is lost. |
| Dashboard: replace the view dropdown with tabs | Most people will not find the other three views | Low |
| Blue-to-orange background, frosted glass and glows | **Not removed.** Tried in Steps B to B3, then reversed. See section 6. | None |
| "Updates automatically every 15 seconds" and the instructions below it | Repeated on every work page | Low |
| Staff: the single "My work" tab | It has nothing to switch to | Low |
| Assignment rows: "View ticket details" and "Open work actions" | Make the row open the work, with one "Details" link | Low. Update the scripts that click these buttons. |
| Needs review: five equal buttons per row | Keep "Confirm grouping" and "Split or merge", and move the rest into the opened complaint | Low |
| "Overdue" badge next to "Overdue by 8 minutes" | Says the same thing twice | Low |
| "Clock stopped" and "Clock paused" | Unclear. Use "Waiting for reporters", or show nothing. | Low |
| Complaint page: centre point, report span, grouping limit, GPS uncertainty | Move to the "How these reports were grouped" page, so the feature is kept | Low |
| Verification page: two paragraphs of rules | One sentence, with "How this is decided" to expand | Low |
| Settings: text about tokens and the mail service | Technical words shown to citizens | Low |
| "Forgot password?" on sign-in | Leads to "not available". Keep the page for old links. | Low |
| Report form: second "Photo" label, and "Discard draft" on an empty form | Repeated or not needed | Low |

### In the code

| Item | Reason | Risk |
|---|---|---|
| `categoryGlyphs.tsx`, 8 unused component options, 3 unused types | Nothing uses them | Low |
| IBM Plex Sans | Loaded but never used. IBM Plex Mono stays for ticket numbers. | Low |
| About 60 unused CSS selectors and 110 overridden declarations | They have no effect | Low, if checked at every width |
| `committed-light.css`: merge into `civic-interface.css` | One theme written twice; 76 selectors appear in several files | Medium |
| `viewport-layout.css` and `team-performance.css`: merge into the parts they adjust | Same reason | Medium to high. They control scrolling. |

**Keep:** automatic grouping and its explanation page, citizen verification, deadlines and escalation, role permissions, the offline outbox, the audit log, "Show as a table" on charts, the focus ring and the skip link. Also keep `report-worker.js`, which tools wrongly list as unused.

## 6. Design direction: "Morning sky"

**Changed on 26 December 2026.** The first version of this section replaced the glass look with plain white cards and no gradients. That was built in Steps B to B3 and then reversed: the original NagrikSetu look is back. The layouts from Steps B to B3 stay.

The look is a blue-to-orange morning sky, glass panels, round controls and navy selected tabs. It lives in `frontend/src/app/sky-theme.css`, and its colours are tokens in `frontend/src/app/globals.css`. The theme changes colour, corners, light and motion only. Sizes and positions stay in the layout files.

**Colours.** Text needs a contrast of 4.5:1 or better over both the lightest and the darkest part of the background behind it.

| Use | Token | Colour |
|---|---|---|
| Sky | in `.app-shell` | Blue `#C3E2F6` and `#CFE8F3`, orange `#FDE4CD`, over `#EAF3FA` |
| Glass panels / lighter glass inside them | `--glass` / `--glass-thin` | White at 62% / 50% |
| Panel edge | `--glass-edge` | White at 85% |
| Solid surfaces: menus, dialogs, sticky bars | `--surface-raised` | `#F8FBFF` |
| Main text / quieter text | `--ink` / `--ink-muted` | `#0B2540` / `#46607A` |
| Main buttons, links, selected tabs | `--brand-primary` | Navy `#0B3B5E` |
| Orange | `--brand-orange` | `#A04506`, logo only |
| Dangerous actions and overdue | `--st-breached` | Red `#B01818` |
| Thin lines / input borders | `--rule` / `--rule-strong` | Navy at 16% / `#6F879D` |
| Status colours | `--st-*` | Always with an icon and a word |

**Type.** The system font, with IBM Plex Mono for ticket numbers. Six sizes:

| Use | Size |
|---|---|
| Large figures | 32 px |
| Page title | 28 px |
| Section heading | 20 px |
| Body text | 16 px |
| Lists, tables and buttons | 14 px |
| Small labels | 13 px |

**Spacing and shape**

- Spacing: 4, 8, 12, 16, 24 and 32 px.
- Corners: 22 px for panels and dialogs, 14 px for inputs, fully rounded for buttons, navigation, tabs and badges.
- Two shadows: a faint one under glass panels (`--glass-shadow`) and a stronger one for things that float, such as menus and dialogs (`--shadow-float`).

**Components**

| Component | Rule |
|---|---|
| Buttons | Main (navy), secondary (glass with an outline), danger (red), and text link. One main button per screen. At least 44 px high. |
| Panels | Glass on the sky. No glass panel inside another; use a thin line or lighter glass instead. |
| Forms | Label above, hint below it, error in red under the field. One column on phones. Final actions ask for confirmation. |
| Tables | 14 px, thin row lines, numbers aligned right. On phones each row becomes a small card. |
| Tabs | One style everywhere: rounded, navy when selected. A second row of tabs is underlined. |
| Lists | Status, title, place, then one line of details |
| Empty, loading and error states | Say what happened and what to do next. |
| Page titles | A real browser title for each page, such as "Report a problem · NagrikSetu" |

**Motion.** Something may move only when it arrives, answers a click or shows real progress. Only loading states loop. With reduced motion turned on, nothing moves.

**Limits.** Every page uses these tokens. No new gradients, colours, fonts or shadows. Readers who ask their device for less transparency or more contrast get a plain page and solid panels.

**Layout.** The main pages fit one laptop window from 1152 x 608, and the report form from 1024 x 544. Details on a complaint page scroll. Phones, small windows and enlarged text scroll as a normal page.

**Wording.** Use the same status words everywhere, with no codes. Replace "your municipality" with neutral words, and keep one line saying this is a student project with sample data.

## 7. The five changes a recruiter would notice most

1. **A first visit that looks alive on a phone.** Show the "Starting the demo server" notice, and say this is a student project with sample data.
2. **A clear dashboard.** Four strong figures, visible tabs, and less empty space.
3. **One consistent look.** The morning sky and glass panels, one button set, one tab style, six text sizes.
4. **A complaint page that tells the story.** Report, assignment, repair and citizen confirmation at a glance, with the technical grouping details one click away.
5. **A work screen that is quick to use.** Compact rows, controls that are not cut off, and assignments that can be seen and corrected.

## 8. Decisions needed before Phase 3

1. **Java changes.** H4 to H7, M10, M12 and M14 cannot be fixed in the frontend alone. Recommended: allow small Java fixes for these, each with a test. H6 changes a security rule: a just-used sign-in token would still be accepted for about 10 seconds.
2. **The look.** Decided: the original sky and glass look stays. See section 6.
3. **The list in section 5.** Approve all of it, or name the rows to keep.
4. **Privacy.** Anyone can see each report's exact position and description, and the notes staff write when assigning, starting or merging. Recommended for now: label those note boxes "Shown publicly", and leave positions as they are.

## 9. Evidence

Screenshots are on the test computer in `artifacts/frontend-review/before/`, in one folder per tester. Git ignores that folder.
