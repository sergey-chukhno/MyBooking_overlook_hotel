package com.MyBooking.common.port;

import com.MyBooking.auth.domain.User;

import java.util.Optional;
import java.util.UUID;

/**
 * Cross-module port owned by the {@code auth} bounded context.
 * Provides user identity lookups without exposing {@code UserRepository} to other modules.
 */
public interface UserIdentityPort {

    Optional<User> findById(Long id);

    Optional<User> findByIdForUpdate(Long id);

    Optional<User> findByPublicId(UUID publicId);

    Optional<User> findByEmail(String email);

    User save(User user);
}
