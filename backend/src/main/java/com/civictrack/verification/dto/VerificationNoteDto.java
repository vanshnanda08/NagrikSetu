package com.civictrack.verification.dto;

import com.civictrack.verification.Verification;

import java.time.Instant;

/**
 * What a reporter wrote when they said a repair had not worked, for the staff
 * who have to go back. It carries no name and no account ID: the crew need to
 * know what is wrong, not who said so.
 */
public record VerificationNoteDto(int round, String note, Instant createdAt) {

    public static VerificationNoteDto from(Verification verification) {
        return new VerificationNoteDto(
                verification.getVerificationRound(), verification.getComment(), verification.getCreatedAt());
    }
}
