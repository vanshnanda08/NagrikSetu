# Udhey’s NagrikSetu Java Evaluation Guide

[Demo route](#what-to-open-during-the-demo) · [Login](#1-login-sessions-and-authorization) · [Workflow](#3-ticket-workflow-and-repair-proof) · [Priority and SLA](#4-priority-sla-and-escalation) · [Voting](#5-citizen-verification-and-closure) · [Viva questions](#questions-the-examiner-may-ask) · [Java file index](#java-file-index)

## What to say about my contribution

> I worked on the Java workflow after a ticket is created. I can explain how login and permissions work, how the supervisor assigns the ticket, how staff submit repair proof, and how citizens verify it. I also worked on the rules that calculate priority and deadlines, escalate overdue work, and record each step in the ticket history.

This guide follows the agreed presentation split. Your part begins with an existing issue and the municipal or citizen actions around it. Shared services appear when they are called by those actions. [Vansh’s Java guide](VANSH-JAVA-EVALUATION.md) · [Technical glossary](NAGRIKSETU-TECHNICAL-GLOSSARY.md)

## What to open during the demo

| On the screen | Open in the code | What to point to |
|---|---|---|
| Supervisor logs in and opens Assignments | [AuthService.java](../../backend/src/main/java/com/civictrack/user/auth/AuthService.java), [AssignmentBoardService.java](../../backend/src/main/java/com/civictrack/issue/board/AssignmentBoardService.java) | Java checks the password and issues tokens. It scopes the list and finds workers eligible for assignment. |
| Supervisor acknowledges and assigns the issue | [IssueController.java](../../backend/src/main/java/com/civictrack/issue/api/IssueController.java), [IssueLifecycleService.java](../../backend/src/main/java/com/civictrack/issue/IssueLifecycleService.java), [TransitionPolicy.java](../../backend/src/main/java/com/civictrack/issue/policy/TransitionPolicy.java) | The controller checks role and access. The service loads the issue and the proposed worker. The policy checks the move and the worker’s eligibility. |
| Staff start work and upload repair proof | [IssueLifecycleService.java](../../backend/src/main/java/com/civictrack/issue/IssueLifecycleService.java), [IssueStatusService.java](../../backend/src/main/java/com/civictrack/issue/IssueStatusService.java) | The action opens a verification round and pauses the clock. The issue and its history are saved together. |
| A citizen reporter votes Fixed | [VerificationController.java](../../backend/src/main/java/com/civictrack/verification/api/VerificationController.java), [VerificationService.java](../../backend/src/main/java/com/civictrack/verification/VerificationService.java), [VerificationTally.java](../../backend/src/main/java/com/civictrack/issue/policy/VerificationTally.java) | The backend checks eligibility, locks the issue, saves the vote and applies the tally. |
| Public history shows Resolved | [IssueStatusService.java](../../backend/src/main/java/com/civictrack/issue/IssueStatusService.java), [PublicIssueController.java](../../backend/src/main/java/com/civictrack/publicapi/PublicIssueController.java) | The system records the transition. The public API returns history for the same issue reference. |

[Demo recording and local account setup](../DEMO-RUNBOOK.md)

Spring Boot wires the workflow components together when [CivicTrackApplication.java](../../backend/src/main/java/com/civictrack/CivicTrackApplication.java) starts. A controller accepts an HTTP request and reads the JSON into a request object, such as `AssignRequest`. A service applies the rules. A repository loads or saves Java entities, such as `Issue`, through JPA or SQL. A response object, such as `IssueDto`, defines what the browser gets back. Spring’s `@Transactional` groups related writes, and `@PreAuthorize` runs the permission check before a protected controller action.

## 1. Login, sessions and authorization

### What happens when you sign in?

1. [AuthController.java](../../backend/src/main/java/com/civictrack/user/api/AuthController.java) accepts the JSON request for registration, login, refresh or logout. It calls the shared [RateLimitService.java](../../backend/src/main/java/com/civictrack/abuse/RateLimitService.java) for registration and sign-in attempt checks.
2. [AuthService.java](../../backend/src/main/java/com/civictrack/user/auth/AuthService.java) normalizes the email and loads the account. At registration it checks identity uniqueness, uses [PasswordPolicy.java](../../backend/src/main/java/com/civictrack/user/auth/PasswordPolicy.java) to validate the password, hashes it with BCrypt and creates a citizen account. Municipal accounts are configured separately. At login it checks that the account is active and the supplied password matches the stored hash.
3. [TokenService.java](../../backend/src/main/java/com/civictrack/user/auth/TokenService.java) issues a signed **access JWT** and **refresh JWT**. The default access lifetime is **15 minutes** and the default refresh lifetime is **30 days**. It stores a SHA-256 digest of the refresh token and the session family information. The browser keeps the access token in memory. Next’s server handler sets the refresh token in an HttpOnly cookie.
4. For a protected request, the browser supplies the access JWT in an Authorization header. [SecurityConfig.java](../../backend/src/main/java/com/civictrack/config/SecurityConfig.java), [TokenSupport.java](../../backend/src/main/java/com/civictrack/user/auth/TokenSupport.java) and [SecurityJwtValidators.java](../../backend/src/main/java/com/civictrack/user/auth/SecurityJwtValidators.java) validate it and interpret its role claim. The API expects an access token in this position.

### How does refresh work?

`AuthService.refresh()` validates the refresh token, locks the user row and loads the hashed session record. It checks whether the record is expired, consumed or revoked. A successful refresh consumes the old token and creates a new pair using the current account and scope. If an already consumed token reappears, the service revokes its family. The transaction is configured to preserve that revocation even when the endpoint responds with an authentication error. An access token that was issued earlier can remain valid up to its expiry.

[AccountSecurityController.java](../../backend/src/main/java/com/civictrack/user/api/AccountSecurityController.java) exposes session listing and revocation. [ProfileService.java](../../backend/src/main/java/com/civictrack/user/ProfileService.java) handles profile and password changes. The deploy signing-key guard validates the server setting at startup. Current sign-in uses passwords. Email delivery and password recovery are deferred in the hosted configuration. [Backend auth settings](../../backend/src/main/resources/application.yml) · [Deploy settings](../../backend/src/main/resources/application-deploy.yml)

### Three permission checks to remember

| Check | Java file | Question answered |
|---|---|---|
| Authentication and endpoint role | [SecurityConfig.java](../../backend/src/main/java/com/civictrack/config/SecurityConfig.java), [IssueController.java](../../backend/src/main/java/com/civictrack/issue/api/IssueController.java) | Is the token valid, and does this role generally have permission to use this endpoint? |
| Ticket access | [IssueAccessGuard.java](../../backend/src/main/java/com/civictrack/issue/IssueAccessGuard.java), [IssueScope.java](../../backend/src/main/java/com/civictrack/issue/IssueScope.java) | Does this particular issue fall within the actor’s assigned scope? |
| Action rule | [TransitionPolicy.java](../../backend/src/main/java/com/civictrack/issue/policy/TransitionPolicy.java), [Guards.java](../../backend/src/main/java/com/civictrack/issue/policy/Guards.java) | Can this action happen in the current status, with this assignee and evidence? |

Staff normally need the issue’s department and any assigned ward restriction must match. Supervisors may qualify by department or by ward. A valid escalation owner can receive access to an issue they have been assigned through escalation. The administrator’s citywide access still follows action-specific rules. A citizen vote uses its own check for the citizen’s reporter relationship.

## 2. Staff queue and assignment board

[StaffQueueController.java](../../backend/src/main/java/com/civictrack/issue/api/StaffQueueController.java) receives the requested tab and sort. [QueueTab.java](../../backend/src/main/java/com/civictrack/issue/QueueTab.java) and [QueueSort.java](../../backend/src/main/java/com/civictrack/issue/QueueSort.java) define the allowed choices. `IssueLifecycleService.queue()` checks municipal scope and passes it to SQL in [IssueRepository.java](../../backend/src/main/java/com/civictrack/issue/IssueRepository.java). SQL filters before choosing the page, so tab or sort cannot widen access. The query orders by the requested date or priority rule, using fixed tie-breaking, and then paginates the results. The UI defaults to newest first and the API retains its priority default when the caller omits the sort.

[AssignmentBoardController.java](../../backend/src/main/java/com/civictrack/issue/board/AssignmentBoardController.java) and [AssignmentBoardService.java](../../backend/src/main/java/com/civictrack/issue/board/AssignmentBoardService.java) build the supervisor’s work and worker choices. During assignment, the backend checks the selected account again. The user must be active, have an allowed municipal role and belong to the department. A staff member’s assigned ward must match when the ward restriction is present. The frontend list helps the supervisor choose a worker and the backend makes the final decision.

[StaffOverviewController.java](../../backend/src/main/java/com/civictrack/issue/api/StaffOverviewController.java) reaches [StaffOverviewService.java](../../backend/src/main/java/com/civictrack/dashboard/StaffOverviewService.java) to return scoped staff and departmental totals. The visible work queue refreshes through ordinary frontend requests. The backend applies the same access scope each time.

## 3. Ticket workflow and repair proof

[IssueStatus.java](../../backend/src/main/java/com/civictrack/issue/IssueStatus.java) defines the possible states. [TransitionPolicy.java](../../backend/src/main/java/com/civictrack/issue/policy/TransitionPolicy.java) matches a pair of states to allowed roles and reusable guards. A guard is a small check such as “this staff member is the assignee” or “the note is long enough.” The controller checks role and ticket scope, then `IssueLifecycleService` builds a [TransitionContext.java](../../backend/src/main/java/com/civictrack/issue/policy/TransitionContext.java) containing facts such as the user, current time, selected worker, note or photo. The policy checks the transition before the state service writes anything.

| Demo action | What Java changes |
|---|---|
| **Acknowledge** | From New to Acknowledged. Sets the acknowledgement time and writes the history entry. |
| **Assign** | From Acknowledged to Assigned. Checks the worker, then records the assignee and assignment time. |
| **Start** | From Assigned or Reopened to In progress. Staff starting an assigned ticket are checked against the assignee. Reopened work has a distinct scope rule. |
| **Submit repair proof** | From In progress to Pending verification. The proof endpoint runs [PhotoEvidenceService.java](../../backend/src/main/java/com/civictrack/media/PhotoEvidenceService.java). Java needs a proof photo and a note of at least **20 characters**. It stores the evidence and advances the verification round. Reused proof can flag the issue for review. |
| **Reject** | An eligible supervisor or admin can reject an open issue with a reason. The state service records the reason and history. |
| **Close** | An admin can close eligible open or resolved work with a recorded reason. Closing before resolution is tracked separately from a successful repair. |

`IssueStatusService.transition()` accounts for the SLA clock before writing the new state. It applies status-specific changes, inserts an [IssueStatusHistory.java](../../backend/src/main/java/com/civictrack/issue/IssueStatusHistory.java) record and publishes an [IssueTransitioned.java](../../backend/src/main/java/com/civictrack/issue/IssueTransitioned.java) event. Synchronous notification writes share that transaction. An exception rolls those changes back. For concurrent routine actions, the issue’s **version** lets Java detect a stale write and return a conflict. Voting, timeout settlement and manual closure use issue row locks.

## 4. Priority, SLA and escalation

### Priority tells the queue what needs attention

[PriorityCalculator.java](../../backend/src/main/java/com/civictrack/issue/PriorityCalculator.java) applies the project’s scoring rule and [Priority.java](../../backend/src/main/java/com/civictrack/issue/Priority.java) gives the resulting band.

```text
score = category severity
      + 12 × log₂(1 + distinct reporters)
      + 0.15 × active age in hours
      + 20 × escalation level
      + 15 × reopen count
```

Active age starts at the first report and subtracts credited pause time. The logarithm means the next reporter adds fewer points when a ticket already has many reporters. A log-in identity or guest device can contribute to the count. Bands are **Low below 25**, **Medium from 25**, **High from 50** and **Critical from 80**. [PriorityRecomputer.java](../../backend/src/main/java/com/civictrack/issue/PriorityRecomputer.java) periodically checks aging work so its priority can change even while nobody is viewing it.

### SLA sets the work deadline

**SLA** means service-level agreement. [SlaService.java](../../backend/src/main/java/com/civictrack/sla/SlaService.java) uses the category’s base allowance and the priority band to calculate the deadline candidate.

| Priority | Factor | Allowance with a 72-hour base |
|---|---:|---:|
| Critical | 0.25 | 18 hours |
| High | 0.5 | 36 hours |
| Medium | 1.0 | 72 hours |
| Low | 1.5 | 108 hours |

The policy calculates a candidate from the first report time. `applyPriority()` updates the stored priority and can tighten an un-escalated deadline. It preserves an existing escalation grant. In the workflow, entering a non-running state such as Pending verification records the pause start. Returning to a clock-running state credits the elapsed pause. Breach checks use **stored due time + accumulated paused seconds** and apply only while the clock runs.

**Example for sir.** If 10 hours remain when staff send the proof and verification takes two hours before the ticket reopens, those two hours are credited back. The department keeps the remaining time unless another rule changes the deadline.

### How an overdue issue moves up the ladder

- **Level 0:** ordinary department responsibility.
- **Level 1:** department head.
- **Level 2:** parent department head.
- **Level 3:** ward officer.
- **Level 4:** administrator.

[SlaEscalationJob.java](../../backend/src/main/java/com/civictrack/sla/SlaEscalationJob.java) calls [SlaSweepService.java](../../backend/src/main/java/com/civictrack/sla/SlaSweepService.java) every five minutes under the standard profile. [SchedulingConfig.java](../../backend/src/main/java/com/civictrack/config/SchedulingConfig.java) gives ShedLock a shared database lock provider. The sweep finds overdue tickets and calls `EscalationService.escalateOne()` for each in a separate transaction. The service locks the issue, checks again that it is still overdue and below the maximum level, builds an [EscalationEvent.java](../../backend/src/main/java/com/civictrack/sla/escalation/EscalationEvent.java) and applies the guarded update. The database makes issue plus level unique.

[LadderResolvers.java](../../backend/src/main/java/com/civictrack/sla/escalation/LadderResolvers.java) finds the eligible person for each rung. If a rung has no eligible owner, the level advances, the audit records the unstaffed rung and the previous assignee is retained. The rearm grant divides the priority-based full allowance by **2 to the power of the new level**, with a standard **two-hour floor**. The demo profile can shorten configured timings. [Standard timing settings](../../backend/src/main/resources/application.yml) · [Demo timing settings](../../backend/src/main/resources/application-demo.yml)

**Why both ShedLock and database checks?** ShedLock coordinates which server starts the scheduled job. Row locks, a unique event and the guarded update protect the actual issue change. The sweep lets its short selection transaction release row locks before processing each issue in a new transaction.

## 5. Citizen verification and closure

### How a vote becomes an outcome

1. [VerificationController.java](../../backend/src/main/java/com/civictrack/verification/api/VerificationController.java) receives the vote at `POST /api/v1/issues/{id}/verify`. Spring checks the citizen role and the issue guard checks that the account reported this issue.
2. [VerificationService.java](../../backend/src/main/java/com/civictrack/verification/VerificationService.java) locks the issue row, reads the current round and checks for a previous vote by this citizen. If the issue is accepting votes, it saves the verdict for this **issue, round and citizen**. The database also enforces one vote for that combination.
3. [VerificationQuorumService.java](../../backend/src/main/java/com/civictrack/verification/VerificationQuorumService.java) counts the votes in the active round. [VerificationTally.java](../../backend/src/main/java/com/civictrack/issue/policy/VerificationTally.java) decides whether the tally calls for opening the ticket again, resolving it or continuing to wait.
4. When the outcome requires a state change, the service uses [IssueStatusService.java](../../backend/src/main/java/com/civictrack/issue/IssueStatusService.java) with the internal **SYSTEM** actor. The transition is recorded in history.

```text
Confirmations needed = min(3, max(1, round half the number of distinct reporters up))
```

| Situation | Outcome |
|---|---|
| The first vote is Not fixed, or nonzero rejections tie or lead | Reopens. The rejecting rule is checked first. |
| Fixed votes reach the required number | Resolves. With two distinct reporters, one eligible Fixed vote can reach quorum. |
| The timeout passes without reaching quorum | The default window is **72 hours**. If confirmations lead or there are no rejections, the timeout can resolve the issue. With zero votes it records **resolved without verification**. |
| Staff submit proof again after reopening | Creates a new round. Older votes remain in history and the new round starts with its own tally. |

[VerificationSweepJob.java](../../backend/src/main/java/com/civictrack/verification/VerificationSweepJob.java) and [VerificationSweepService.java](../../backend/src/main/java/com/civictrack/verification/VerificationSweepService.java) find rounds past their deadlines and resolved issues ready for automatic closing. Individual settlements recheck state under a lock. The standard quiet period for automatic closure is **seven days** after resolution. A qualifying recurrence can reopen a resolved issue within its category’s recurrence window. Manual admin closure is a separate action with a recorded reason.

## 6. Notifications, engagement and dashboard numbers

- **Notifications.** [NotificationService.java](../../backend/src/main/java/com/civictrack/notification/NotificationService.java) listens to issue transitions and writes in-app notices for the eligible audience. [NotificationController.java](../../backend/src/main/java/com/civictrack/notification/api/NotificationController.java) shows the caller’s notices and marks them read. The durable notice belongs to the same database transaction as the change it describes.
- **My reports, following and messages.** [MyReportsController.java](../../backend/src/main/java/com/civictrack/me/MyReportsController.java) returns the citizen’s submitted reports and links to their issues. [IssueEngagementService.java](../../backend/src/main/java/com/civictrack/issue/IssueEngagementService.java) handles following and scoped private clarification. Following subscribes to updates. Voting needs the actual reporter relationship.
- **Dashboard.** [DashboardController.java](../../backend/src/main/java/com/civictrack/dashboard/DashboardController.java) calls [DashboardService.java](../../backend/src/main/java/com/civictrack/dashboard/DashboardService.java) and [DashboardQueries.java](../../backend/src/main/java/com/civictrack/dashboard/DashboardQueries.java) for issue counts, trends, overdue work and SLA compliance. The user-facing elapsed resolution measure includes verification time. SLA compliance compares the repair claim to the effective deadline. Closure before resolution is counted separately. [DepartmentAnalyticsService.java](../../backend/src/main/java/com/civictrack/dashboard/DepartmentAnalyticsService.java) applies supervisor scope to team performance.
- **Live update.** [DashboardStream.java](../../backend/src/main/java/com/civictrack/stream/DashboardStream.java) waits for committed changes before sending a hint to refresh the dashboard. The browser fetches fresh numbers through the API. Vansh’s guide covers the public event and tracking endpoints in more detail.
- **Admin configuration and audit.** [AdminConfigurationController.java](../../backend/src/main/java/com/civictrack/config/AdminConfigurationController.java) protects changes to existing users, categories, departments and wards, records before and after values, and has a guard for the last active admin. [AuditController.java](../../backend/src/main/java/com/civictrack/audit/AuditController.java) is the shared read and export path for recorded actions. Supervisor actions on flagged groups go through the shared moderation and scope rules.

## Questions the examiner may ask

| Question | Answer you can give |
|---|---|
| Where do you check permissions? | Spring Security checks the token and role. The issue guard checks ticket access. The transition policy checks the state, assignee and evidence for the action. |
| Why can staff submit proof but the citizen verifies? | The staff action records the claim and opens verification. The verdict rules use eligible reporter votes, or a system timeout, to settle it. |
| Can a different citizen verify the ticket? | The vote endpoint checks that the signed-in account actually reported it. A follower can receive updates. |
| How do you prevent two votes by one person? | Java locks the issue, checks the current round and records at most one vote for that issue, round and citizen. The database has the same uniqueness constraint. |
| Why does the deadline pause? | After staff submit proof, the next action is with the citizen. The department’s working time is credited for the verification wait if the ticket returns to work. |
| What is the difference between priority and SLA? | Priority ranks urgency. SLA sets the work deadline. The priority band scales the category’s base allowance. |
| What is the difference between an issue lock and ShedLock? | ShedLock coordinates the scheduled job across servers. An issue row lock protects updates to one ticket. |
| What happens after the final escalation level? | Level 4 is terminal for further SLA escalations. The overdue ticket remains visible for follow-up. |
| What happens if a report recurs? | A qualifying nearby report can trigger reopening during the category’s recurrence window. The Java state service records the reopen and increments the relevant counters within their limits. |
| Why is a JWT different from a database session record? | The short-lived signed token is sent with API requests. A hashed refresh-session record lets the backend renew or revoke the longer-lived sign-in session. |

## Java tests to know

| Test | What it checks |
|---|---|
| [AuthApiIT.java](../../backend/src/test/java/com/civictrack/user/AuthApiIT.java), [RecoveryAndRotationIT.java](../../backend/src/test/java/com/civictrack/user/RecoveryAndRotationIT.java) and [SecurityFeaturesIT.java](../../backend/src/test/java/com/civictrack/user/SecurityFeaturesIT.java) | Sign-in endpoints, token type and session or recovery behavior. |
| [WorkflowScopeIT.java](../../backend/src/test/java/com/civictrack/issue/WorkflowScopeIT.java), [TransitionPolicyTest.java](../../backend/src/test/java/com/civictrack/issue/TransitionPolicyTest.java) and [IssueLifecycleApiIT.java](../../backend/src/test/java/com/civictrack/issue/IssueLifecycleApiIT.java) | Which role can act, which issue it can act on, and which transitions are allowed. |
| [AssignmentBoardIT.java](../../backend/src/test/java/com/civictrack/issue/board/AssignmentBoardIT.java), [StaffQueuePagingIT.java](../../backend/src/test/java/com/civictrack/issue/StaffQueuePagingIT.java) and [StaffQueueTabIT.java](../../backend/src/test/java/com/civictrack/issue/StaffQueueTabIT.java) | Eligible assignments, scoped queue tabs and ordering or pagination. |
| [IssueConcurrentActionIT.java](../../backend/src/test/java/com/civictrack/issue/IssueConcurrentActionIT.java) and [AdminClosureIT.java](../../backend/src/test/java/com/civictrack/issue/AdminClosureIT.java) | Concurrent workflow updates and protected closure behavior. |
| [PriorityCalculatorTest.java](../../backend/src/test/java/com/civictrack/issue/PriorityCalculatorTest.java), [PriorityAgeingIT.java](../../backend/src/test/java/com/civictrack/sla/PriorityAgeingIT.java) and [SlaClockIT.java](../../backend/src/test/java/com/civictrack/sla/SlaClockIT.java) | Scoring, the effect of time, and SLA pause or resume. |
| [EscalationLadderIT.java](../../backend/src/test/java/com/civictrack/sla/EscalationLadderIT.java), [EscalationIdempotencyIT.java](../../backend/src/test/java/com/civictrack/sla/EscalationIdempotencyIT.java), [EscalationJobLockIT.java](../../backend/src/test/java/com/civictrack/sla/EscalationJobLockIT.java) and [SlaRearmRegressionIT.java](../../backend/src/test/java/com/civictrack/sla/SlaRearmRegressionIT.java) | Ladder ownership, repeat-job safety, ShedLock and preservation of a rearmed deadline. |
| [VerificationLoopIT.java](../../backend/src/test/java/com/civictrack/verification/VerificationLoopIT.java), [VerificationTallyTest.java](../../backend/src/test/java/com/civictrack/verification/VerificationTallyTest.java) and [VerificationSweepIT.java](../../backend/src/test/java/com/civictrack/verification/VerificationSweepIT.java) | Eligible votes, overlapping votes, vote decisions, timeout and closure. |
| [IssueEngagementIT.java](../../backend/src/test/java/com/civictrack/issue/IssueEngagementIT.java), [MyReportsIT.java](../../backend/src/test/java/com/civictrack/me/MyReportsIT.java), [DashboardMetricsIT.java](../../backend/src/test/java/com/civictrack/dashboard/DashboardMetricsIT.java) and [AdminConfigurationIT.java](../../backend/src/test/java/com/civictrack/config/AdminConfigurationIT.java) | Scoped citizen features, dashboard calculations and admin changes. |

The test links show where to explain the expected behavior. The project’s November closeout records the separate browser, hosted and local checks that were run. [Dated verification evidence](../NON_PHONE_CLOSEOUT.md)

## Java file index

These are the production Java files assigned to this walkthrough. See [Vansh’s index](VANSH-JAVA-EVALUATION.md#java-file-index) for intake, geographic grouping, media, public tracking and the shared moderation and audit implementation.

### Security, accounts and sessions

| Java file | What it does |
|---|---|
| [SecurityConfig.java](../../backend/src/main/java/com/civictrack/config/SecurityConfig.java) | Configures Spring Security, public routes, JWT validation, CORS and BCrypt. |
| [SecurityProblemHandlers.java](../../backend/src/main/java/com/civictrack/config/SecurityProblemHandlers.java) | Formats unauthorized and forbidden responses from the security filter. |
| [Actor.java](../../backend/src/main/java/com/civictrack/user/Actor.java) | Represents the caller’s identity, role, ward and department for business rules. |
| [Actors.java](../../backend/src/main/java/com/civictrack/user/auth/Actors.java) | Converts validated JWT claims to an Actor for controllers and guards. |
| [Role.java](../../backend/src/main/java/com/civictrack/user/Role.java) | Defines citizen, staff, supervisor, admin and the internal system role. |
| [AppUser.java](../../backend/src/main/java/com/civictrack/user/AppUser.java) | Maps user details, password hash, organization scope and account state. |
| [UserRepository.java](../../backend/src/main/java/com/civictrack/user/UserRepository.java) | Reads and saves user accounts and organization assignments. |
| [AuthController.java](../../backend/src/main/java/com/civictrack/user/api/AuthController.java) | Handles registration, sign-in, refresh and logout requests. |
| [AuthService.java](../../backend/src/main/java/com/civictrack/user/auth/AuthService.java) | Applies account rules, verifies credentials and rotates refresh sessions. |
| [TokenService.java](../../backend/src/main/java/com/civictrack/user/auth/TokenService.java) | Mints access and refresh JWTs and stores refresh-session digests. |
| [TokenSupport.java](../../backend/src/main/java/com/civictrack/user/auth/TokenSupport.java) | Provides JWT encoder, decoder and role-conversion support. |
| [JwtProperties.java](../../backend/src/main/java/com/civictrack/user/auth/JwtProperties.java) | Binds JWT configuration and expiry settings. |
| [SecurityJwtValidators.java](../../backend/src/main/java/com/civictrack/user/auth/SecurityJwtValidators.java) | Checks configured JWT constraints, including token type. |
| [TokenDigests.java](../../backend/src/main/java/com/civictrack/user/auth/TokenDigests.java) | Hashes tokens and provides the SHA-256 helper reused for submission digests. |
| [PasswordPolicy.java](../../backend/src/main/java/com/civictrack/user/auth/PasswordPolicy.java) | Checks minimum length and the BCrypt byte limit. |
| [DeploySigningKeyGuard.java](../../backend/src/main/java/com/civictrack/user/auth/DeploySigningKeyGuard.java) | Rejects unsafe fixture or invalid signing keys for deployment. |
| [DemoAccountBootstrap.java](../../backend/src/main/java/com/civictrack/user/auth/DemoAccountBootstrap.java) | Sets initial passwords for eligible seeded municipal accounts. |
| [EmailAlreadyRegisteredException.java](../../backend/src/main/java/com/civictrack/user/auth/EmailAlreadyRegisteredException.java) | Reports an identity that already exists. |
| [InvalidCredentialsException.java](../../backend/src/main/java/com/civictrack/user/auth/InvalidCredentialsException.java) | Signals rejected credentials or a session that cannot be used. |
| [RegisterRequest.java](../../backend/src/main/java/com/civictrack/user/dto/RegisterRequest.java) | Carries the public registration fields. |
| [LoginRequest.java](../../backend/src/main/java/com/civictrack/user/dto/LoginRequest.java) | Carries email and password for sign-in. |
| [RefreshRequest.java](../../backend/src/main/java/com/civictrack/user/dto/RefreshRequest.java) | Carries the refresh credential for session operations. |
| [TokenResponse.java](../../backend/src/main/java/com/civictrack/user/dto/TokenResponse.java) | Returns token and session information to the Next auth handler. |
| [AccountSecurityController.java](../../backend/src/main/java/com/civictrack/user/api/AccountSecurityController.java) | Exposes account session settings, session revocation and retired MFA routes. |
| [ProfileController.java](../../backend/src/main/java/com/civictrack/user/api/ProfileController.java) | Exposes the signed-in user’s profile and password actions. |
| [ProfileService.java](../../backend/src/main/java/com/civictrack/user/ProfileService.java) | Checks and saves profile or password changes. |
| [ProfileRefusedException.java](../../backend/src/main/java/com/civictrack/user/ProfileRefusedException.java) | Explains a profile change that fails business checks. |
| [ProfileDto.java](../../backend/src/main/java/com/civictrack/user/dto/ProfileDto.java) | Defines the profile fields returned to the account owner. |
| [UpdateProfileRequest.java](../../backend/src/main/java/com/civictrack/user/dto/UpdateProfileRequest.java) | Carries editable profile fields. |
| [ChangePasswordRequest.java](../../backend/src/main/java/com/civictrack/user/dto/ChangePasswordRequest.java) | Carries current and new password values for validation. |
| [EmailPreferencesController.java](../../backend/src/main/java/com/civictrack/user/api/EmailPreferencesController.java) | Reads or updates a user’s notification preferences. |
| [RecoveryController.java](../../backend/src/main/java/com/civictrack/user/api/RecoveryController.java) | Holds the password recovery endpoints for the deferred email flow. |
| [PasswordRecoveryService.java](../../backend/src/main/java/com/civictrack/user/auth/PasswordRecoveryService.java) | Manages reset tokens and password changes when recovery is enabled. |

### Issue model, permissions and transitions

| Java file | What it does |
|---|---|
| [Issue.java](../../backend/src/main/java/com/civictrack/issue/Issue.java) | Maps the ticket, assignment, geometry, status, SLA and verification data. |
| [IssueRepository.java](../../backend/src/main/java/com/civictrack/issue/IssueRepository.java) | Runs issue reads, scoped queues, spatial matching and lock-sensitive database queries. |
| [IssueController.java](../../backend/src/main/java/com/civictrack/issue/api/IssueController.java) | Exposes protected issue actions and details. |
| [IssueLifecycleService.java](../../backend/src/main/java/com/civictrack/issue/IssueLifecycleService.java) | Loads the issue and prepares the facts required for each action. |
| [IssueStatusService.java](../../backend/src/main/java/com/civictrack/issue/IssueStatusService.java) | Applies allowed transitions, SLA time, history and events. |
| [IssueStatus.java](../../backend/src/main/java/com/civictrack/issue/IssueStatus.java) | Defines all ticket stages and which stages run the SLA clock. |
| [IssueScope.java](../../backend/src/main/java/com/civictrack/issue/IssueScope.java) | Encodes who can access a particular ticket and its queue scope. |
| [IssueAccessGuard.java](../../backend/src/main/java/com/civictrack/issue/IssueAccessGuard.java) | Exposes ticket, verification and department checks to Spring Security. |
| [IssueStatusHistory.java](../../backend/src/main/java/com/civictrack/issue/IssueStatusHistory.java) | Represents a recorded ticket transition. |
| [IssueStatusHistoryRepository.java](../../backend/src/main/java/com/civictrack/issue/IssueStatusHistoryRepository.java) | Reads and saves transition history. |
| [IssueTransitioned.java](../../backend/src/main/java/com/civictrack/issue/IssueTransitioned.java) | Carries the committed-or-pending transition details to event listeners. |
| [IssueNotFoundException.java](../../backend/src/main/java/com/civictrack/issue/IssueNotFoundException.java) | Signals that the specified issue could not be loaded. |
| [Transition.java](../../backend/src/main/java/com/civictrack/issue/policy/Transition.java) | Identifies a permitted move by its from and to statuses. |
| [TransitionContext.java](../../backend/src/main/java/com/civictrack/issue/policy/TransitionContext.java) | Bundles facts such as time, evidence, assignment and vote tally for a rule. |
| [TransitionPolicy.java](../../backend/src/main/java/com/civictrack/issue/policy/TransitionPolicy.java) | Maps legal state changes to roles and required guards. |
| [Guard.java](../../backend/src/main/java/com/civictrack/issue/policy/Guard.java) | Defines the common contract for a transition check. |
| [Guards.java](../../backend/src/main/java/com/civictrack/issue/policy/Guards.java) | Implements individual checks such as assignee, note length and proof. |
| [ForbiddenTransitionException.java](../../backend/src/main/java/com/civictrack/issue/policy/ForbiddenTransitionException.java) | Identifies a role that cannot perform the requested transition. |
| [IllegalTransitionException.java](../../backend/src/main/java/com/civictrack/issue/policy/IllegalTransitionException.java) | Identifies a status change missing from the state machine. |
| [TransitionGuardException.java](../../backend/src/main/java/com/civictrack/issue/policy/TransitionGuardException.java) | Identifies a precondition that failed during a transition. |
| [IssueDto.java](../../backend/src/main/java/com/civictrack/issue/dto/IssueDto.java) | Carries the protected issue view. |
| [AssignRequest.java](../../backend/src/main/java/com/civictrack/issue/dto/AssignRequest.java) | Carries the selected worker and any note. |
| [CloseRequest.java](../../backend/src/main/java/com/civictrack/issue/dto/CloseRequest.java) | Carries the reason for manual closure. |
| [RejectRequest.java](../../backend/src/main/java/com/civictrack/issue/dto/RejectRequest.java) | Carries the reason for rejecting work. |
| [ResolveRequest.java](../../backend/src/main/java/com/civictrack/issue/dto/ResolveRequest.java) | Carries repair proof details for submission to verification. |
| [TransitionRequest.java](../../backend/src/main/java/com/civictrack/issue/dto/TransitionRequest.java) | Carries shared inputs for simpler status actions. |

### Assignment board and queues

| Java file | What it does |
|---|---|
| [AssignmentBoardController.java](../../backend/src/main/java/com/civictrack/issue/board/AssignmentBoardController.java) | Exposes supervisor queues and eligible department members. |
| [AssignmentBoardService.java](../../backend/src/main/java/com/civictrack/issue/board/AssignmentBoardService.java) | Builds scoped assignment data and eligible worker lists. |
| [BoardRowDto.java](../../backend/src/main/java/com/civictrack/issue/board/BoardRowDto.java) | Represents an issue row on the assignment board. |
| [MemberDto.java](../../backend/src/main/java/com/civictrack/issue/board/MemberDto.java) | Represents an eligible department member in assignment results. |
| [StaffQueueController.java](../../backend/src/main/java/com/civictrack/issue/api/StaffQueueController.java) | Exposes scoped, paginated staff work lists. |
| [StaffOverviewController.java](../../backend/src/main/java/com/civictrack/issue/api/StaffOverviewController.java) | Exposes staff and department overview data. |
| [QueueRowDto.java](../../backend/src/main/java/com/civictrack/issue/dto/QueueRowDto.java) | Formats one staff queue item. |
| [QueueSort.java](../../backend/src/main/java/com/civictrack/issue/QueueSort.java) | Defines the allowed priority, newest and oldest orders. |
| [QueueTab.java](../../backend/src/main/java/com/civictrack/issue/QueueTab.java) | Defines the queue views used to filter issues. |
| [Department.java](../../backend/src/main/java/com/civictrack/department/Department.java) | Maps an organizational department, parent and head. |
| [DepartmentRepository.java](../../backend/src/main/java/com/civictrack/department/DepartmentRepository.java) | Loads department hierarchy and associated reference information. |

### Priority, SLA and escalation

| Java file | What it does |
|---|---|
| [Priority.java](../../backend/src/main/java/com/civictrack/issue/Priority.java) | Defines the score bands. |
| [PriorityCalculator.java](../../backend/src/main/java/com/civictrack/issue/PriorityCalculator.java) | Calculates score from severity, distinct reporters, age, escalation and reopenings. |
| [PriorityRecomputer.java](../../backend/src/main/java/com/civictrack/issue/PriorityRecomputer.java) | Recalculates issue priority as time passes. |
| [SlaService.java](../../backend/src/main/java/com/civictrack/sla/SlaService.java) | Calculates allowances, breach deadlines and escalation rearms. |
| [SlaProperties.java](../../backend/src/main/java/com/civictrack/sla/SlaProperties.java) | Binds the schedule, maximum level, batch size and rearm defaults. |
| [SlaEscalationJob.java](../../backend/src/main/java/com/civictrack/sla/SlaEscalationJob.java) | Invokes the automated overdue sweep under a ShedLock lease. |
| [SlaSweepService.java](../../backend/src/main/java/com/civictrack/sla/SlaSweepService.java) | Collects breach candidates, processes them independently and refreshes priorities. |
| [EscalationService.java](../../backend/src/main/java/com/civictrack/sla/escalation/EscalationService.java) | Locks a ticket, rechecks breach, advances its level and records the event. |
| [EscalationLadder.java](../../backend/src/main/java/com/civictrack/sla/escalation/EscalationLadder.java) | Holds the configured order and terminal level. |
| [LadderResolvers.java](../../backend/src/main/java/com/civictrack/sla/escalation/LadderResolvers.java) | Provides the rules for finding the owner at each ladder level. |
| [EscalationResolver.java](../../backend/src/main/java/com/civictrack/sla/escalation/EscalationResolver.java) | Defines the contract for finding a level’s owner. |
| [EscalationEvent.java](../../backend/src/main/java/com/civictrack/sla/escalation/EscalationEvent.java) | Stores the old and new responsibility and timing. |
| [EscalationEventRepository.java](../../backend/src/main/java/com/civictrack/sla/escalation/EscalationEventRepository.java) | Persists and reads escalation events. |
| [EscalationOutcome.java](../../backend/src/main/java/com/civictrack/sla/escalation/EscalationOutcome.java) | Names outcomes such as escalated, terminal or already handled. |
| [EscalationReason.java](../../backend/src/main/java/com/civictrack/sla/escalation/EscalationReason.java) | Defines the reasons used in escalation records. |
| [ConcurrentEscalationException.java](../../backend/src/main/java/com/civictrack/sla/escalation/ConcurrentEscalationException.java) | Signals that the guarded escalation update failed. |
| [SchedulingConfig.java](../../backend/src/main/java/com/civictrack/config/SchedulingConfig.java) | Configures ShedLock and the database-backed lock provider. |

### Repair verification

| Java file | What it does |
|---|---|
| [VerificationController.java](../../backend/src/main/java/com/civictrack/verification/api/VerificationController.java) | Serves verification views and handles eligible citizen votes. |
| [VerificationService.java](../../backend/src/main/java/com/civictrack/verification/VerificationService.java) | Locks issues, records votes and applies settlement or quiet-period closure. |
| [VerificationQuorumService.java](../../backend/src/main/java/com/civictrack/verification/VerificationQuorumService.java) | Counts the current round’s votes and builds the tally. |
| [VerificationTally.java](../../backend/src/main/java/com/civictrack/issue/policy/VerificationTally.java) | Encodes the quorum, rejection and timeout rules. |
| [VerificationSweepJob.java](../../backend/src/main/java/com/civictrack/verification/VerificationSweepJob.java) | Runs the automatic verification and closure sweep. |
| [VerificationSweepService.java](../../backend/src/main/java/com/civictrack/verification/VerificationSweepService.java) | Finds issues due for verification settlement or auto-closure. |
| [VerificationViewService.java](../../backend/src/main/java/com/civictrack/verification/VerificationViewService.java) | Reads the issue, round, evidence and the citizen-facing verification state. |
| [VerificationProperties.java](../../backend/src/main/java/com/civictrack/verification/VerificationProperties.java) | Binds the verification timeout and quiet-period defaults. |
| [Verification.java](../../backend/src/main/java/com/civictrack/verification/Verification.java) | Maps a vote linked to issue, round and citizen. |
| [VerificationRepository.java](../../backend/src/main/java/com/civictrack/verification/VerificationRepository.java) | Persists votes and reads round results. |
| [Verdict.java](../../backend/src/main/java/com/civictrack/verification/Verdict.java) | Defines FIXED and NOT_FIXED. |
| [AlreadyVerifiedException.java](../../backend/src/main/java/com/civictrack/verification/AlreadyVerifiedException.java) | Explains that the citizen has already voted in the round. |
| [VerificationNotOpenException.java](../../backend/src/main/java/com/civictrack/verification/VerificationNotOpenException.java) | Explains that the ticket is not accepting a verification vote. |
| [VerifyRequest.java](../../backend/src/main/java/com/civictrack/verification/dto/VerifyRequest.java) | Carries a verdict and optional reason. |
| [VoteResultDto.java](../../backend/src/main/java/com/civictrack/verification/dto/VoteResultDto.java) | Reports the recorded vote, resulting status and tally. |
| [AwaitingVerdictDto.java](../../backend/src/main/java/com/civictrack/verification/dto/AwaitingVerdictDto.java) | Represents an issue awaiting the citizen’s verdict. |
| [VerificationViewDto.java](../../backend/src/main/java/com/civictrack/verification/dto/VerificationViewDto.java) | Describes the selected repair and vote context. |

### Notifications and citizen engagement

| Java file | What it does |
|---|---|
| [IssueEngagementController.java](../../backend/src/main/java/com/civictrack/issue/api/IssueEngagementController.java) | Exposes follow and private clarification endpoints. |
| [IssueEngagementService.java](../../backend/src/main/java/com/civictrack/issue/IssueEngagementService.java) | Applies participant permissions and persists follow/message actions. |
| [MyReportsController.java](../../backend/src/main/java/com/civictrack/me/MyReportsController.java) | Returns the signed-in citizen’s reports and their issue links. |
| [MyReportDto.java](../../backend/src/main/java/com/civictrack/me/MyReportDto.java) | Formats one of a citizen’s reports for that list. |
| [NotificationService.java](../../backend/src/main/java/com/civictrack/notification/NotificationService.java) | Creates in-app notifications from transitions and direct events. |
| [Notification.java](../../backend/src/main/java/com/civictrack/notification/Notification.java) | Maps a stored notification and its read state. |
| [NotificationRepository.java](../../backend/src/main/java/com/civictrack/notification/NotificationRepository.java) | Reads, counts and updates notifications for a recipient. |
| [NotificationType.java](../../backend/src/main/java/com/civictrack/notification/NotificationType.java) | Defines the notification types. |
| [NotificationController.java](../../backend/src/main/java/com/civictrack/notification/api/NotificationController.java) | Lists or marks notifications read for the caller. |
| [NotificationDto.java](../../backend/src/main/java/com/civictrack/notification/api/NotificationDto.java) | Formats a notification response. |
| [MailDelivery.java](../../backend/src/main/java/com/civictrack/notification/MailDelivery.java) | Implements optional SMTP or HTTPS email delivery for the deferred outbound flow. |
| [MailProperties.java](../../backend/src/main/java/com/civictrack/notification/MailProperties.java) | Holds optional email delivery configuration. |

### Dashboard, analytics and admin configuration

| Java file | What it does |
|---|---|
| [DashboardController.java](../../backend/src/main/java/com/civictrack/dashboard/DashboardController.java) | Exposes public dashboard summary, metrics, department, ward and breach views. |
| [DashboardService.java](../../backend/src/main/java/com/civictrack/dashboard/DashboardService.java) | Coordinates public dashboard reads and their response shapes. |
| [DashboardQueries.java](../../backend/src/main/java/com/civictrack/dashboard/DashboardQueries.java) | Aggregates public issue statistics and overdue work. |
| [DashboardProperties.java](../../backend/src/main/java/com/civictrack/dashboard/DashboardProperties.java) | Holds dashboard settings such as thresholds and display limits. |
| [DashboardSummaryDto.java](../../backend/src/main/java/com/civictrack/dashboard/DashboardSummaryDto.java) | Carries main counts and summaries. |
| [DashboardMetricsDto.java](../../backend/src/main/java/com/civictrack/dashboard/DashboardMetricsDto.java) | Carries metrics and time-series data. |
| [BreachingIssueDto.java](../../backend/src/main/java/com/civictrack/dashboard/BreachingIssueDto.java) | Represents a currently overdue issue in a dashboard result. |
| [DepartmentAccountabilityDto.java](../../backend/src/main/java/com/civictrack/dashboard/DepartmentAccountabilityDto.java) | Carries public department outcome and compliance metrics. |
| [DepartmentAnalyticsService.java](../../backend/src/main/java/com/civictrack/dashboard/DepartmentAnalyticsService.java) | Builds team-performance results within supervisor scope. |
| [DepartmentAnalyticsDto.java](../../backend/src/main/java/com/civictrack/dashboard/DepartmentAnalyticsDto.java) | Formats supervisor team analytics. |
| [AnalyticsController.java](../../backend/src/main/java/com/civictrack/moderation/api/AnalyticsController.java) | Exposes the protected team analytics endpoint. |
| [AnalyticsRefusedException.java](../../backend/src/main/java/com/civictrack/dashboard/AnalyticsRefusedException.java) | Explains a request for analytics outside accepted scope. |
| [ScopedDashboardQueries.java](../../backend/src/main/java/com/civictrack/dashboard/ScopedDashboardQueries.java) | Aggregates data with department or ward scope applied. |
| [ScopeMetricsDto.java](../../backend/src/main/java/com/civictrack/dashboard/ScopeMetricsDto.java) | Holds metrics for a selected scope. |
| [StaffAnalyticsQueries.java](../../backend/src/main/java/com/civictrack/dashboard/StaffAnalyticsQueries.java) | Reads the staff and department overview statistics. |
| [StaffOverviewService.java](../../backend/src/main/java/com/civictrack/dashboard/StaffOverviewService.java) | Builds staff overview results from scoped queries. |
| [StaffOverviewDto.java](../../backend/src/main/java/com/civictrack/dashboard/StaffOverviewDto.java) | Formats the personal and departmental overview. |
| [WardDashboardService.java](../../backend/src/main/java/com/civictrack/dashboard/WardDashboardService.java) | Builds the public ward detail view. |
| [WardDashboardDto.java](../../backend/src/main/java/com/civictrack/dashboard/WardDashboardDto.java) | Carries ward metrics and geographic summaries. |
| [WardDetailQueries.java](../../backend/src/main/java/com/civictrack/dashboard/WardDetailQueries.java) | Runs ward detail, density and recurrence queries. |
| [WardNotFoundException.java](../../backend/src/main/java/com/civictrack/dashboard/WardNotFoundException.java) | Signals that the requested ward does not exist. |
| [AdminConfigurationController.java](../../backend/src/main/java/com/civictrack/config/AdminConfigurationController.java) | Handles authorized settings edits and writes before/after audit records. |
