package com.MyBooking.room.domain;

/**
 * P4-W4-T02: Industry-standard 7-state hospitality operational room status machine.
 * Projects atomically onto coarse {@link RoomStatus} so reservation overlap and availability
 * queries remain 100% intact.
 */
public enum OperationalRoomStatus {
    /** Vacant Dirty — unoccupied, awaiting housekeeping turnover cleaning. */
    VD,
    /** Vacant Clean — cleaned by housekeeping, awaiting inspection before selling/check-in. */
    VC,
    /** Inspected — cleaned and verified ready for immediate guest check-in. */
    INS,
    /** Occupied Clean — guest in-house, room serviced/clean. */
    OC,
    /** Occupied Dirty — guest in-house, stayover cleaning required. */
    OD,
    /** Out of Order — major maintenance/safety outage; room blocked from selling. */
    OOO,
    /** Out of Service — temporary minor hold (touch-up, deep clean, VIP prep). */
    OOS;

    /**
     * Projects this fine-grained operational state onto the coarse {@link RoomStatus}.
     */
    public RoomStatus toCoarseStatus() {
        return switch (this) {
            case VD, VC, INS -> RoomStatus.AVAILABLE;
            case OC, OD -> RoomStatus.OCCUPIED;
            case OOO, OOS -> RoomStatus.OUT_OF_SERVICE;
        };
    }

    /**
     * Deterministic mapping from legacy coarse {@link RoomStatus} (mirrors V18 SQL backfill).
     */
    public static OperationalRoomStatus fromCoarseDefault(RoomStatus status) {
        if (status == null) {
            return INS;
        }
        return switch (status) {
            case AVAILABLE -> INS;
            case OCCUPIED -> OC;
            case OUT_OF_SERVICE -> OOO;
        };
    }

    public boolean isBlocked() {
        return this == OOO || this == OOS;
    }

    public boolean isVacant() {
        return this == VD || this == VC || this == INS;
    }

    public boolean isOccupied() {
        return this == OC || this == OD;
    }
}
