package com.civictrack.issue;

/** The work cannot be handed over like this. Answered with 409 and this sentence. */
public class ReassignmentRefusedException extends RuntimeException {

    public ReassignmentRefusedException(String message) {
        super(message);
    }
}
