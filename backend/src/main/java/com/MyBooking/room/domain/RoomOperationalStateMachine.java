package com.MyBooking.room.domain;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.exception.ConflictException;
import org.springframework.security.access.AccessDeniedException;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static com.MyBooking.room.domain.OperationalRoomStatus.*;

/**
 * P4-W4-T02: Pure domain state machine enforcing role-guarded 7-state room transitions
 * and mandatory reasons for maintenance holds and SUPER_ADMIN emergency overrides.
 */
public final class RoomOperationalStateMachine {

    private record TransitionKey(OperationalRoomStatus from, OperationalRoomStatus to) {}

    private record TransitionRule(Set<Role> allowedRoles, boolean requiresReason) {}

    private static final Set<Role> HOUSEKEEPING_ROLES = EnumSet.of(
        Role.HOUSEKEEPING, Role.PROPERTY_MANAGER, Role.SUPER_ADMIN, Role.ADMIN
    );

    private static final Set<Role> FRONT_DESK_ROLES = EnumSet.of(
        Role.FRONT_DESK, Role.EMPLOYEE, Role.PROPERTY_MANAGER, Role.SUPER_ADMIN, Role.ADMIN
    );

    private static final Set<Role> MAINTENANCE_ROLES = EnumSet.of(
        Role.MAINTENANCE, Role.PROPERTY_MANAGER, Role.SUPER_ADMIN, Role.ADMIN
    );

    private static final Set<Role> OOO_FLAG_ROLES = EnumSet.of(
        Role.HOUSEKEEPING, Role.MAINTENANCE, Role.PROPERTY_MANAGER, Role.SUPER_ADMIN, Role.ADMIN
    );

    private static final Set<Role> OOS_VACANT_FLAG_ROLES = EnumSet.of(
        Role.HOUSEKEEPING, Role.MAINTENANCE, Role.FRONT_DESK, Role.EMPLOYEE,
        Role.PROPERTY_MANAGER, Role.SUPER_ADMIN, Role.ADMIN
    );

    private static final Set<Role> OOS_OCCUPIED_FLAG_ROLES = EnumSet.of(
        Role.HOUSEKEEPING, Role.MAINTENANCE, Role.PROPERTY_MANAGER, Role.SUPER_ADMIN, Role.ADMIN
    );

    private static final Set<Role> OPERATIONAL_ROLES = EnumSet.of(
        Role.HOUSEKEEPING, Role.MAINTENANCE, Role.FRONT_DESK, Role.EMPLOYEE,
        Role.PROPERTY_MANAGER, Role.SUPER_ADMIN, Role.ADMIN
    );

    private static final Map<TransitionKey, TransitionRule> STANDARD_RULES = buildStandardRules();

    private RoomOperationalStateMachine() {}

    private static Map<TransitionKey, TransitionRule> buildStandardRules() {
        java.util.HashMap<TransitionKey, TransitionRule> map = new java.util.HashMap<>();

        // Housekeeping cleaning lifecycle
        map.put(new TransitionKey(VD, VC), new TransitionRule(HOUSEKEEPING_ROLES, false));
        map.put(new TransitionKey(OD, OC), new TransitionRule(HOUSEKEEPING_ROLES, false));

        // Front desk & management inspection / check-in / check-out / stayover lifecycle
        map.put(new TransitionKey(VC, INS), new TransitionRule(FRONT_DESK_ROLES, false));
        map.put(new TransitionKey(INS, OC), new TransitionRule(FRONT_DESK_ROLES, false));
        map.put(new TransitionKey(OC, VD), new TransitionRule(FRONT_DESK_ROLES, false));
        map.put(new TransitionKey(OD, VD), new TransitionRule(FRONT_DESK_ROLES, false));
        map.put(new TransitionKey(OC, OD), new TransitionRule(FRONT_DESK_ROLES, false));

        // Maintenance recovery always returns room to VD for housekeeping turnover
        map.put(new TransitionKey(OOO, VD), new TransitionRule(MAINTENANCE_ROLES, false));
        map.put(new TransitionKey(OOS, VD), new TransitionRule(MAINTENANCE_ROLES, false));

        // Flagging active rooms OOO / OOS requires a mandatory reason.
        // FRONT_DESK / EMPLOYEE may only place vacant rooms (VD, VC, INS) into OOS.
        for (OperationalRoomStatus active : List.of(VD, VC, INS, OC, OD)) {
            map.put(new TransitionKey(active, OOO), new TransitionRule(OOO_FLAG_ROLES, true));
            Set<Role> oosRoles = active.isVacant() ? OOS_VACANT_FLAG_ROLES : OOS_OCCUPIED_FLAG_ROLES;
            map.put(new TransitionKey(active, OOS), new TransitionRule(oosRoles, true));
        }

        // Switching between OOO and OOS requires Maintenance/PM/Super Admin + mandatory reason
        map.put(new TransitionKey(OOO, OOS), new TransitionRule(MAINTENANCE_ROLES, true));
        map.put(new TransitionKey(OOS, OOO), new TransitionRule(MAINTENANCE_ROLES, true));

        return Map.copyOf(map);
    }

    /**
     * Validates a transition from {@code from} to {@code to} for {@code role} and optional {@code reason}.
     *
     * @throws AccessDeniedException if caller role is not permitted to mutate operational room statuses or perform this transition
     * @throws ConflictException     if the transition is a no-op or illegal outside the standard workflow for non-global-admin roles
     * @throws BusinessRuleException if a mandatory reason is missing or blank
     */
    public static void validateTransition(
            OperationalRoomStatus from,
            OperationalRoomStatus to,
            Role role,
            String reason
    ) {
        if (from == null || to == null) {
            throw new BusinessRuleException("Current and target operational statuses are required");
        }
        if (role == null || !OPERATIONAL_ROLES.contains(role)) {
            throw new AccessDeniedException("Role is not authorized to change operational room status");
        }
        if (from == to) {
            throw new ConflictException("Room is already in operational status " + to);
        }

        TransitionRule rule = STANDARD_RULES.get(new TransitionKey(from, to));
        if (rule != null) {
            if (!rule.allowedRoles().contains(role)) {
                throw new AccessDeniedException(
                    "Role " + role + " is not authorized to transition room from " + from + " to " + to
                );
            }
            if (rule.requiresReason() && isBlank(reason)) {
                throw new BusinessRuleException(
                    "A reason is required when transitioning room from " + from + " to " + to
                );
            }
            return;
        }

        // Outside standard workflow: only SUPER_ADMIN / ADMIN may perform supervised emergency override with mandatory reason
        if (role.isGlobalAdmin()) {
            if (isBlank(reason)) {
                throw new BusinessRuleException(
                    "A reason is required for emergency override transition from " + from + " to " + to
                );
            }
            return;
        }

        throw new ConflictException("Illegal room status transition from " + from + " to " + to);
    }

    /**
     * Returns whether transitioning from {@code from} to {@code to} as {@code role} requires a mandatory reason.
     */
    public static boolean requiresReason(OperationalRoomStatus from, OperationalRoomStatus to, Role role) {
        if (from == null || to == null || from == to || role == null || !OPERATIONAL_ROLES.contains(role)) {
            return false;
        }
        TransitionRule rule = STANDARD_RULES.get(new TransitionKey(from, to));
        if (rule != null) {
            return rule.requiresReason();
        }
        return role.isGlobalAdmin();
    }

    /**
     * Computes valid next operational statuses for the given {@code from} status and caller {@code role}.
     * Non-operational / read-only roles always receive an empty list.
     * For {@code SUPER_ADMIN}/{@code ADMIN}, standard transitions are ordered first, followed by emergency override targets.
     */
    public static List<OperationalRoomStatus> allowedNextStatuses(OperationalRoomStatus from, Role role) {
        if (from == null || role == null || !OPERATIONAL_ROLES.contains(role)) {
            return List.of();
        }
        List<OperationalRoomStatus> standardAllowed = new ArrayList<>();
        List<OperationalRoomStatus> overrides = new ArrayList<>();

        for (OperationalRoomStatus candidate : OperationalRoomStatus.values()) {
            if (candidate == from) {
                continue;
            }
            TransitionRule rule = STANDARD_RULES.get(new TransitionKey(from, candidate));
            if (rule != null && rule.allowedRoles().contains(role)) {
                standardAllowed.add(candidate);
            } else if (role.isGlobalAdmin()) {
                overrides.add(candidate);
            }
        }

        if (!overrides.isEmpty()) {
            standardAllowed.addAll(overrides);
        }
        return List.copyOf(standardAllowed);
    }

    private static boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }
}
