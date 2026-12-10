package com.MyBooking.common.port;

import com.MyBooking.auth.domain.User;

/**
 * Cross-module port owned by the {@code loyalty} bounded context.
 * Decouples {@code auth} JIT identity provisioning from {@code LoyaltyAccountRepository}.
 */
public interface LoyaltyAccountPort {

    void ensureLoyaltyAccountExists(User user);
}
