package com.civictrack.common.error;

/** Reports that the submitted coordinates fall outside the serviced wards. */
public class OutsideServiceAreaException extends RuntimeException {

    public OutsideServiceAreaException(double lat, double lng) {
        super("Coordinate (%.6f, %.6f) falls outside every serviced ward".formatted(lat, lng));
    }
}
