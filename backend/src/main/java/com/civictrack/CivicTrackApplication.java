package com.civictrack;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Starts the Spring Boot backend, discovers configuration properties, and enables
 * scheduled jobs.
 */
@SpringBootApplication
@ConfigurationPropertiesScan
@EnableScheduling
public class CivicTrackApplication {

    public static void main(String[] args) {
        SpringApplication.run(CivicTrackApplication.class, args);
    }
}
