package com.civictrack.common.error;

/** Reports that the requested complaint category is missing or inactive. */
public class UnknownCategoryException extends RuntimeException {

    private final String code;

    public UnknownCategoryException(String code) {
        super("Unknown or inactive category: " + code);
        this.code = code;
    }

    public String getCode() {
        return code;
    }
}
