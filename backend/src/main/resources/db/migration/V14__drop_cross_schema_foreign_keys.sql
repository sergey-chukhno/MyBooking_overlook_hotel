-- ============================================================================
-- P4-W1-T02: Drop Cross-Schema SQL Foreign Keys & Index Soft-Reference Columns
-- ============================================================================
-- Drops every foreign key constraint whose source table schema differs from
-- its referenced table schema, while strictly preserving all intra-schema FKs.
-- Adds idempotent B-tree indexes on cross-schema reference columns so lookups
-- and joins remain fast without cross-schema FK constraints.
-- ============================================================================

DO $$
DECLARE
    fk RECORD;
BEGIN
    FOR fk IN
        SELECT
            src_ns.nspname AS source_schema,
            src_tbl.relname AS source_table,
            con.conname AS constraint_name
        FROM pg_constraint con
        JOIN pg_class src_tbl ON src_tbl.oid = con.conrelid
        JOIN pg_namespace src_ns ON src_ns.oid = src_tbl.relnamespace
        JOIN pg_class dst_tbl ON dst_tbl.oid = con.confrelid
        JOIN pg_namespace dst_ns ON dst_ns.oid = dst_tbl.relnamespace
        WHERE con.contype = 'f'
          AND src_ns.nspname IN ('auth', 'work', 'room', 'booking', 'event', 'loyalty', 'feedback')
          AND dst_ns.nspname IN ('auth', 'work', 'room', 'booking', 'event', 'loyalty', 'feedback')
          AND src_ns.nspname <> dst_ns.nspname
        ORDER BY src_ns.nspname, src_tbl.relname, con.conname
    LOOP
        EXECUTE format(
            'ALTER TABLE %I.%I DROP CONSTRAINT %I',
            fk.source_schema,
            fk.source_table,
            fk.constraint_name
        );
    END LOOP;
END $$;

-- Ensure explicit B-tree indexes exist on all cross-schema soft-reference columns
CREATE INDEX IF NOT EXISTS idx_work_announcement_created_by ON work.announcement (created_by_user_id);
CREATE INDEX IF NOT EXISTS idx_work_announcement_reply_user ON work.announcement_reply (user_id);
CREATE INDEX IF NOT EXISTS idx_work_employee_task_employee ON work.employee_task (employee_user_id);
CREATE INDEX IF NOT EXISTS idx_work_employee_training_employee ON work.employee_training (employee_user_id);
CREATE INDEX IF NOT EXISTS idx_work_leave_request_employee ON work.leave_request (employee_user_id);
CREATE INDEX IF NOT EXISTS idx_work_shift_employee ON work.shift (employee_user_id);

CREATE INDEX IF NOT EXISTS idx_room_status_update_updated_by ON room.room_status_update (updated_by_user_id);

CREATE INDEX IF NOT EXISTS idx_booking_reservation_client ON booking.reservation (client_id);
CREATE INDEX IF NOT EXISTS idx_booking_reservation_room ON booking.reservation (room_id);

CREATE INDEX IF NOT EXISTS idx_event_event_installation ON event.event (installation_id);
CREATE INDEX IF NOT EXISTS idx_event_booking_client ON event.event_booking (client_user_id);
CREATE INDEX IF NOT EXISTS idx_event_booking_reservation ON event.event_booking (reservation_id);
CREATE INDEX IF NOT EXISTS idx_event_notification_user ON event.event_notification (user_id);

CREATE INDEX IF NOT EXISTS idx_loyalty_account_user ON loyalty.loyalty_account (user_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_transaction_reservation ON loyalty.loyalty_transaction (reservation_id);

CREATE INDEX IF NOT EXISTS idx_feedback_reservation ON feedback.feedback (reservation_id);
CREATE INDEX IF NOT EXISTS idx_feedback_user ON feedback.feedback (user_id);
CREATE INDEX IF NOT EXISTS idx_feedback_reply_admin_user ON feedback.feedback_reply (admin_user_id);
