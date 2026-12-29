package com.MyBooking.room.domain;

import com.MyBooking.auth.domain.Role;
import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.exception.ConflictException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static com.MyBooking.room.domain.OperationalRoomStatus.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * P4-W4-T02: Exhaustive 7x7 transition matrix unit tests across all hospitality roles.
 */
class RoomOperationalStateMachineTest {

    private static final List<Role> TEST_ROLES = List.of(
        Role.HOUSEKEEPING,
        Role.MAINTENANCE,
        Role.FRONT_DESK,
        Role.PROPERTY_MANAGER,
        Role.SUPER_ADMIN,
        Role.AUDITOR
    );

    @Test
    @DisplayName("OperationalRoomStatus projects deterministically to/from coarse RoomStatus")
    void coarseProjectionAndBackfillMapping_ShouldMatchSpec() {
        assertThat(VD.toCoarseStatus()).isEqualTo(RoomStatus.AVAILABLE);
        assertThat(VC.toCoarseStatus()).isEqualTo(RoomStatus.AVAILABLE);
        assertThat(INS.toCoarseStatus()).isEqualTo(RoomStatus.AVAILABLE);
        assertThat(OC.toCoarseStatus()).isEqualTo(RoomStatus.OCCUPIED);
        assertThat(OD.toCoarseStatus()).isEqualTo(RoomStatus.OCCUPIED);
        assertThat(OOO.toCoarseStatus()).isEqualTo(RoomStatus.OUT_OF_SERVICE);
        assertThat(OOS.toCoarseStatus()).isEqualTo(RoomStatus.OUT_OF_SERVICE);

        assertThat(fromCoarseDefault(RoomStatus.AVAILABLE)).isEqualTo(INS);
        assertThat(fromCoarseDefault(RoomStatus.OCCUPIED)).isEqualTo(OC);
        assertThat(fromCoarseDefault(RoomStatus.OUT_OF_SERVICE)).isEqualTo(OOO);
        assertThat(fromCoarseDefault(null)).isEqualTo(INS);

        assertThat(OOO.isBlocked()).isTrue();
        assertThat(OOS.isBlocked()).isTrue();
        assertThat(INS.isBlocked()).isFalse();
        assertThat(VD.isVacant()).isTrue();
        assertThat(OC.isOccupied()).isTrue();
        assertThat(OD.isOccupied()).isTrue();
    }

    @Test
    @DisplayName("Full 7x7 transition matrix strictly enforces role permissions, 409 illegals, and mandatory reasons")
    void fullSevenBySevenMatrix_ShouldEnforceEveryRoleAndReasonRule() {
        Map<OperationalRoomStatus, Set<OperationalRoomStatus>> hkStandard = new EnumMap<>(OperationalRoomStatus.class);
        hkStandard.put(VD, EnumSet.of(VC, OOO, OOS));
        hkStandard.put(VC, EnumSet.of(OOO, OOS));
        hkStandard.put(INS, EnumSet.of(OOO, OOS));
        hkStandard.put(OC, EnumSet.of(OOO, OOS));
        hkStandard.put(OD, EnumSet.of(OC, OOO, OOS));
        hkStandard.put(OOO, EnumSet.noneOf(OperationalRoomStatus.class));
        hkStandard.put(OOS, EnumSet.noneOf(OperationalRoomStatus.class));

        Map<OperationalRoomStatus, Set<OperationalRoomStatus>> maintStandard = new EnumMap<>(OperationalRoomStatus.class);
        maintStandard.put(VD, EnumSet.of(OOO, OOS));
        maintStandard.put(VC, EnumSet.of(OOO, OOS));
        maintStandard.put(INS, EnumSet.of(OOO, OOS));
        maintStandard.put(OC, EnumSet.of(OOO, OOS));
        maintStandard.put(OD, EnumSet.of(OOO, OOS));
        maintStandard.put(OOO, EnumSet.of(VD, OOS));
        maintStandard.put(OOS, EnumSet.of(VD, OOO));

        Map<OperationalRoomStatus, Set<OperationalRoomStatus>> fdStandard = new EnumMap<>(OperationalRoomStatus.class);
        fdStandard.put(VD, EnumSet.of(OOS));
        fdStandard.put(VC, EnumSet.of(INS, OOS));
        fdStandard.put(INS, EnumSet.of(OC, OOS));
        fdStandard.put(OC, EnumSet.of(VD, OD));
        fdStandard.put(OD, EnumSet.of(VD));
        fdStandard.put(OOO, EnumSet.noneOf(OperationalRoomStatus.class));
        fdStandard.put(OOS, EnumSet.noneOf(OperationalRoomStatus.class));

        Map<OperationalRoomStatus, Set<OperationalRoomStatus>> pmStandard = new EnumMap<>(OperationalRoomStatus.class);
        for (OperationalRoomStatus s : OperationalRoomStatus.values()) {
            Set<OperationalRoomStatus> union = EnumSet.noneOf(OperationalRoomStatus.class);
            union.addAll(hkStandard.get(s));
            union.addAll(maintStandard.get(s));
            union.addAll(fdStandard.get(s));
            pmStandard.put(s, union);
        }

        for (Role role : TEST_ROLES) {
            for (OperationalRoomStatus from : OperationalRoomStatus.values()) {
                for (OperationalRoomStatus to : OperationalRoomStatus.values()) {
                    if (role == Role.AUDITOR) {
                        assertThatThrownBy(() -> RoomOperationalStateMachine.validateTransition(from, to, role, "Audit attempt"))
                            .isInstanceOf(AccessDeniedException.class);
                        continue;
                    }
                    if (from == to) {
                        assertThatThrownBy(() -> RoomOperationalStateMachine.validateTransition(from, to, role, "No-op"))
                            .isInstanceOf(ConflictException.class);
                        continue;
                    }

                    boolean isAnyStandard = pmStandard.get(from).contains(to);
                    boolean allowedForRole = switch (role) {
                        case HOUSEKEEPING -> hkStandard.get(from).contains(to);
                        case MAINTENANCE -> maintStandard.get(from).contains(to);
                        case FRONT_DESK -> fdStandard.get(from).contains(to);
                        case PROPERTY_MANAGER -> pmStandard.get(from).contains(to);
                        case SUPER_ADMIN -> true;
                        default -> false;
                    };

                    if (role == Role.SUPER_ADMIN) {
                        boolean needsReason = to == OOO || to == OOS || !isAnyStandard;
                        if (needsReason) {
                            assertThatThrownBy(() -> RoomOperationalStateMachine.validateTransition(from, to, role, "  "))
                                .isInstanceOf(BusinessRuleException.class);
                        }
                        assertThatCode(() -> RoomOperationalStateMachine.validateTransition(from, to, role, "Supervised reason"))
                            .doesNotThrowAnyException();
                    } else if (allowedForRole) {
                        boolean needsReason = to == OOO || to == OOS;
                        if (needsReason) {
                            assertThatThrownBy(() -> RoomOperationalStateMachine.validateTransition(from, to, role, null))
                                .isInstanceOf(BusinessRuleException.class);
                            assertThat(RoomOperationalStateMachine.requiresReason(from, to, role)).isTrue();
                        } else {
                            assertThatCode(() -> RoomOperationalStateMachine.validateTransition(from, to, role, null))
                                .doesNotThrowAnyException();
                            assertThat(RoomOperationalStateMachine.requiresReason(from, to, role)).isFalse();
                        }
                        assertThatCode(() -> RoomOperationalStateMachine.validateTransition(from, to, role, "Valid reason"))
                            .doesNotThrowAnyException();
                    } else if (isAnyStandard) {
                        assertThatThrownBy(() -> RoomOperationalStateMachine.validateTransition(from, to, role, "Valid reason"))
                            .isInstanceOf(AccessDeniedException.class);
                    } else {
                        assertThatThrownBy(() -> RoomOperationalStateMachine.validateTransition(from, to, role, "Valid reason"))
                            .isInstanceOf(ConflictException.class);
                    }
                }
            }
        }
    }

    @Test
    @DisplayName("allowedNextStatuses returns empty for AUDITOR/CLIENT/GUEST and full targets for SUPER_ADMIN")
    void allowedNextStatuses_ShouldRespectRoleVisibility() {
        assertThat(RoomOperationalStateMachine.allowedNextStatuses(VD, Role.AUDITOR)).isEmpty();
        assertThat(RoomOperationalStateMachine.allowedNextStatuses(VD, Role.CLIENT)).isEmpty();
        assertThat(RoomOperationalStateMachine.allowedNextStatuses(VD, Role.GUEST)).isEmpty();
        assertThat(RoomOperationalStateMachine.allowedNextStatuses(VD, Role.REVENUE_MANAGER)).isEmpty();
        assertThat(RoomOperationalStateMachine.allowedNextStatuses(VD, Role.EVENT_COORDINATOR)).isEmpty();

        assertThat(RoomOperationalStateMachine.allowedNextStatuses(VD, Role.HOUSEKEEPING))
            .containsExactlyInAnyOrder(VC, OOO, OOS);
        assertThat(RoomOperationalStateMachine.allowedNextStatuses(VC, Role.FRONT_DESK))
            .containsExactlyInAnyOrder(INS, OOS);
        assertThat(RoomOperationalStateMachine.allowedNextStatuses(OOO, Role.MAINTENANCE))
            .containsExactlyInAnyOrder(VD, OOS);
        assertThat(RoomOperationalStateMachine.allowedNextStatuses(VD, Role.SUPER_ADMIN))
            .hasSize(6)
            .doesNotContain(VD);
    }
}
