package com.MyBooking.common.port;

import java.util.Set;

/**
 * Cross-module port owned by the {@code room} bounded context.
 * Supplies active property IDs for DB-backed multi-property tenancy resolution.
 */
public interface PropertyDirectoryPort {

    Set<Long> findAllActivePropertyIds();

    boolean existsActiveById(Long propertyId);
}
