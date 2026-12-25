-- =====================================================================
-- V13: handing started work to somebody else.
--
-- Its own table rather than a row in issue_status_history, because the notes in
-- that table are public and this one names two employees. Staff only; rows are
-- added and never changed.
-- =====================================================================

CREATE TABLE issue_reassignments (
    id           BIGSERIAL PRIMARY KEY,
    issue_id     UUID          NOT NULL REFERENCES issues(id),
    from_user_id UUID          REFERENCES users(id),   -- null when nobody held it
    to_user_id   UUID          NOT NULL REFERENCES users(id),
    actor_id     UUID          NOT NULL REFERENCES users(id),
    actor_role   VARCHAR(20)   NOT NULL,
    reason       VARCHAR(2000) NOT NULL CHECK (length(btrim(reason)) >= 20),
    created_at   TIMESTAMPTZ   NOT NULL,
    CHECK (from_user_id IS DISTINCT FROM to_user_id)
);

CREATE INDEX idx_reassignments_issue ON issue_reassignments (issue_id, created_at DESC);
CREATE INDEX idx_reassignments_created ON issue_reassignments (created_at DESC);
