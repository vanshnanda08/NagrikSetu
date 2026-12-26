# Going live, and going back

For the owner. Do the steps in order and stop if you do not see what a step says you should see.

**Merging to `main` is the release.** Render (API) and Vercel (site) both watch `main` and start by themselves. They do not wait for the CI tests, and you cannot choose which one finishes first.

**Why step 2 exists.** The new server changes the database when it starts (V12 and V13). Render usually keeps the old server running until the new one is healthy. In those minutes the old server could still escalate a late complaint and take the job from the crew, which V12 has just put right. So we pause escalation first.

## Before

1. **Check the tests.** On the GitHub pull request, *backend*, *frontend* and *verification* must be green.
2. **Pause escalation.** In Render, open the API service, then Environment. Add `CIVICTRACK_SLA_CRON` with the value `-` (one minus sign) and save, so that it deploys. This restarts the *old* version.
   *See:* the deploy is Live, and 10 minutes later the log has no new line with `SLA sweep complete`. If the lines continue, stop here. This setting worked on the old version on a laptop. We have not tried it on Render.
3. **Tell people.** Ask your teammates and anyone using the demo to stop for about 30 minutes. Anything they save after step 4 is lost if you go back with the backup.
4. **Make a backup.** Docker must be running and `backend/.env.seed` must be filled in.
   ```bash
   ./scripts/backup.sh
   ./scripts/restore.sh --self-test
   ```
   *See:* `verified as a custom-format dump`, then `SELF-TEST PASSED`. Copy the new file from `backups/` to a private place outside the project. The script keeps only the newest 8 files, and they are not encrypted.
5. **Write down the way back.** Note the commit that is Live in Render and the current Production deployment in Vercel.

## Go live

6. **Merge** the pull request on GitHub with "Create a merge commit". That makes it easy to undo.
7. **Wait for both.** Until Render says Live, staff pages on the new site can show errors.
   *See in the Render log:* Flyway applying versions 12 and 13, then the service is Live. *See in Vercel:* the new Production deployment is Ready.
8. **Check the server.** Use the API address from Render.
   ```bash
   curl https://<your-api-address>/actuator/health/readiness
   ```
   *See:* `{"status":"UP"}`. If it sleeps, wait two minutes and try again.
9. **Check the database.** In the Supabase SQL editor:
   ```sql
   SELECT version, success FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 2;
   ```
   *See:* 13 and 12, both `true`.

## Check straight away

10. Open the dashboard, a complaint and the map. Sign in as staff, supervisor and administrator, and open Complaints and Notifications in each.
11. **Send one report with a real photo.** This could not be tested on a laptop, because photos there were stand-ins. Write "TEST" in the description. *See:* a ticket number, and the photo on the complaint page. The report is public, so close it as administrator afterwards.
12. **Start escalation again.** Delete `CIVICTRACK_SLA_CRON` in Render and save, so that it deploys. *See:* a `SLA sweep complete` line within about 5 minutes. Do not forget this step: without it nothing is ever escalated.

## Sample data: later, on another day

Do this only when the new version has run well. Make a new backup first, then follow [THAPAR_DATASET.md](THAPAR_DATASET.md). Check there what it does with your TEST report, because it stops if it finds records it does not know.

## When to go back

Go back if the API does not become healthy, people cannot sign in, reports or photos cannot be sent, or complaints are missing or wrong. For a small visual fault, stay and fix it.

**First, in both cases:** set `CIVICTRACK_SLA_CRON` to `-` again, because the old version takes jobs from the crew when it escalates. While it is paused, nothing is escalated. Once you are settled on the old version, delete it if you accept that fault.

### Without the backup (quicker, keeps new reports)

1. In Render and in Vercel, use Rollback on the version from step 5. Rollback may switch off automatic deploys, so check that setting afterwards.
2. In the Supabase SQL editor, run the line below. Without it, Notifications fails for anyone with an "Assigned to you" notice. It deletes those notices.
   ```sql
   DELETE FROM notifications WHERE type = 'WORK_ASSIGNED';
   ```
3. On GitHub, use Revert on the pull request and merge it, so that `main` matches what is live.

The database keeps V12 and V13, and the old server starts with them. We tested that on a local copy.

### With the backup (if data is wrong)

This loses everything saved after step 4. We have not practised it on Supabase.

1. In Render, suspend the API service.
2. Create a **new, empty** Supabase project. Never restore over the old one, and do not delete the old one yet.
3. Restore into it. Use the new project's *session pooler* address and user:
   ```bash
   read -rs NEW_DB_PASSWORD; export NEW_DB_PASSWORD
   ./scripts/restore.sh <backup file> 'jdbc:postgresql://<new host>:5432/postgres' '<new user>' NEW_DB_PASSWORD
   ```
   Type the password after the first line; it stays hidden. *See:* `Restore verified`.
4. In Render, put the new values in `DATABASE_URL`, `DATABASE_USER` and `DATABASE_PASSWORD`. Resume the service and roll back to the old version. Roll back Vercel too.
5. Do step 3 of "Without the backup". Then put the new values in the GitHub backup secrets and in `backend/.env.seed`.

## Not certain: look in the dashboards

- Whether Render still deploys on every commit to `main`. The last record is from 13 November 2026.
- Whether Render keeps the old server running during a deploy on your plan, and which health check path is set. `/actuator/health/readiness` is the right one.
- Whether a suspended Render service can be rolled back before you resume it. If not, resume first and roll back at once, with escalation still paused.
- The exact button names, and whether your Supabase plan allows a second project.
