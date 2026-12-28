package com.civictrack.notification;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class NotificationWordingTest {

    @Test
    @DisplayName("one hour is not written as 1 hours")
    void singularHour() {
        assertThat(NotificationService.hours(1)).isEqualTo("1 hour");
        assertThat(NotificationService.hours(72)).isEqualTo("72 hours");
    }
}
