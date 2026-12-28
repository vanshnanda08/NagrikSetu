package com.civictrack.issue.policy;

import com.civictrack.issue.IssueStatus;

/** The names staff see on screen, so that a refusal never shows an internal code. */
final class TransitionWords {

    private TransitionWords() {
    }

    static String of(IssueStatus status) {
        return switch (status) {
            case NEW -> "New";
            case ACKNOWLEDGED -> "Seen";
            case ASSIGNED -> "Assigned";
            case IN_PROGRESS -> "Work under way";
            case PENDING_VERIFICATION -> "Waiting to be checked";
            case RESOLVED -> "Resolved";
            case REOPENED -> "Reopened";
            case CLOSED -> "Closed";
            case REJECTED -> "Rejected";
        };
    }
}
