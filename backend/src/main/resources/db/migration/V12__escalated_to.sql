-- =====================================================================
-- V12: who a late complaint was escalated to, apart from who is doing the work.
--
-- Escalation used to overwrite issues.assigned_to with the senior person, so
-- the crew member lost the job they were working on. The senior person now has
-- a column of their own and assigned_to means one thing: who does the work.
-- =====================================================================

ALTER TABLE issues ADD COLUMN escalated_to UUID REFERENCES users(id);

CREATE INDEX idx_issues_escalated_to ON issues (escalated_to) WHERE escalated_to IS NOT NULL;

-- Complaints that were already escalated. The senior person is whoever the
-- highest staffed rung named.
UPDATE issues i
   SET escalated_to = latest.to_user_id
  FROM (SELECT DISTINCT ON (issue_id) issue_id, to_user_id
          FROM escalation_events
         WHERE to_user_id IS NOT NULL
         ORDER BY issue_id, level DESC) latest
 WHERE latest.issue_id = i.id;

-- Give the work back. The first escalation after the last assignment recorded
-- who held the job at that moment: the crew member, or nobody if a supervisor
-- had not assigned it yet. A complaint assigned after its last escalation has no
-- such event and already names the right person.
UPDATE issues i
   SET assigned_to = first_after.from_user_id
  FROM (SELECT DISTINCT ON (e.issue_id) e.issue_id, e.from_user_id
          FROM escalation_events e
          JOIN issues j ON j.id = e.issue_id
         WHERE e.created_at >= COALESCE(j.assigned_at, '-infinity'::timestamptz)
         ORDER BY e.issue_id, e.created_at, e.level) first_after
 WHERE first_after.issue_id = i.id;
