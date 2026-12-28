package com.civictrack.issue;

import static org.assertj.core.api.Assertions.assertThat;

import com.civictrack.common.error.OutsideServiceAreaException;
import com.civictrack.issue.policy.ForbiddenTransitionException;
import com.civictrack.issue.policy.IllegalTransitionException;
import com.civictrack.user.Role;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class TransitionMessageTest {

    @Test
    @DisplayName("a refusal is written in the words on screen, never in internal codes")
    void plainWords() {
        assertThat(new IllegalTransitionException(IssueStatus.ACKNOWLEDGED, IssueStatus.ACKNOWLEDGED))
                .hasMessage("This complaint is already marked \"Seen\".");
        assertThat(new IllegalTransitionException(IssueStatus.CLOSED, IssueStatus.IN_PROGRESS))
                .hasMessage("A complaint marked \"Closed\" cannot be changed to \"Work under way\".");
        assertThat(new ForbiddenTransitionException(Role.STAFF, IssueStatus.PENDING_VERIFICATION, IssueStatus.RESOLVED))
                .hasMessage("Your account cannot change a complaint from \"Waiting to be checked\" to \"Resolved\".");
        assertThat(new OutsideServiceAreaException(28.6, 77.2))
                .hasMessage("That location is outside the area NagrikSetu covers.");
    }
}
