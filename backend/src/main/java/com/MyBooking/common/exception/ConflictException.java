package com.MyBooking.common.exception;

/**
 * Thrown when an operation conflicts with existing state or uniqueness invariants
 * (mapped to HTTP 409 Conflict by {@link GlobalExceptionHandler}).
 * Extends {@link BusinessRuleException} for backward compatibility with domain unit tests.
 */
public class ConflictException extends BusinessRuleException {

    public ConflictException(String message) {
        super(message);
    }

    public ConflictException(String message, Throwable cause) {
        super(message, cause);
    }
}
