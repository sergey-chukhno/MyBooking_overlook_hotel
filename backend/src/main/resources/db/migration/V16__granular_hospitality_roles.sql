-- ============================================================================
-- P4-W2-T02: 10 Granular Hospitality Roles Schema Expansion (V16)
-- ============================================================================
-- Widens auth.app_user.role and work.announcement.target_role to VARCHAR(32)
-- and updates the role CHECK constraint to allow all 10 canonical hospitality
-- roles plus backward-compatible EMPLOYEE / ADMIN legacy aliases.
-- ============================================================================

ALTER TABLE auth.app_user
    ALTER COLUMN role TYPE VARCHAR(32);

DO $$
DECLARE
    chk RECORD;
BEGIN
    FOR chk IN
        SELECT con.conname
        FROM pg_constraint con
        JOIN pg_class tbl ON tbl.oid = con.conrelid
        JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
        WHERE ns.nspname = 'auth'
          AND tbl.relname = 'app_user'
          AND con.contype = 'c'
          AND pg_get_constraintdef(con.oid) ILIKE '%role%'
    LOOP
        EXECUTE format('ALTER TABLE auth.app_user DROP CONSTRAINT %I', chk.conname);
    END LOOP;
END $$;

ALTER TABLE auth.app_user
    ADD CONSTRAINT chk_app_user_role CHECK (
        role IN (
            'GUEST',
            'CLIENT',
            'HOUSEKEEPING',
            'MAINTENANCE',
            'FRONT_DESK',
            'EVENT_COORDINATOR',
            'REVENUE_MANAGER',
            'PROPERTY_MANAGER',
            'SUPER_ADMIN',
            'AUDITOR',
            'EMPLOYEE',
            'ADMIN'
        )
    );

ALTER TABLE work.announcement
    ALTER COLUMN target_role TYPE VARCHAR(32);
