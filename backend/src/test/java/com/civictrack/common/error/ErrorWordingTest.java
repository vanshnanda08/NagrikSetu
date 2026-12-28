package com.civictrack.common.error;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ErrorWordingTest {

    @Test
    @DisplayName("a refused field reads as a sentence, without the internal field name in front")
    void fieldSentences() {
        assertThat(GlobalExceptionHandler.sentence("password", "password must be at least 10 characters"))
                .isEqualTo("Password must be at least 10 characters.");
        assertThat(GlobalExceptionHandler.sentence("fullName", "must not be blank"))
                .isEqualTo("Full name must not be blank.");
    }

    @Test
    @DisplayName("a refusal for too many tries says how long to wait")
    void waitIsSaid() {
        assertThat(GlobalExceptionHandler.withWait("Too many sign-in attempts.", 840))
                .isEqualTo("Too many sign-in attempts. Try again in about 14 minutes.");
        assertThat(GlobalExceptionHandler.withWait("Daily limit reached.", 7_200))
                .isEqualTo("Daily limit reached. Try again in about 2 hours.");
        assertThat(GlobalExceptionHandler.withWait("Sign-in is busy. Please retry shortly.", 60))
                .isEqualTo("Sign-in is busy. Please retry shortly.");
    }
}
