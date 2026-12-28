package com.civictrack.common.error;

/** Reports that the submitted coordinates fall outside the serviced wards. */
public class OutsideServiceAreaException extends RuntimeException {

    public OutsideServiceAreaException(double lat, double lng) {
        super("That location is outside the area NagrikSetu covers.");
    }
}
