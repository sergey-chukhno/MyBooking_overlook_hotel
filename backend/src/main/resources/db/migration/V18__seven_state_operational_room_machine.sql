-- ============================================================================
-- P4-W4-T02: 7-State Operational Room Status Machine (V18)
-- ============================================================================
-- 1. Adds operational_status VARCHAR(8) NOT NULL DEFAULT 'INS' to room.room
--    with CHECK constraint ('VD', 'VC', 'INS', 'OC', 'OD', 'OOO', 'OOS')
--    and composite index idx_room_property_op_status (property_id, operational_status).
-- 2. Deterministically backfills room.room.operational_status from legacy status:
--      AVAILABLE      -> INS (Inspected / Ready to Sell)
--      OCCUPIED       -> OC  (Occupied Clean)
--      OUT_OF_SERVICE -> OOO (Out of Order)
-- 3. Expands room.room_status_update audit table with:
--      property_id BIGINT NOT NULL DEFAULT 1 (backfilled intra-schema)
--      previous_operational_status VARCHAR(8) (CHECK valid 7-state code or NULL)
--      new_operational_status VARCHAR(8) (CHECK valid 7-state code or NULL)
--      update_reason widened VARCHAR(100) -> VARCHAR(160) (reuses existing notes VARCHAR(500))
--      idx_rsu_property_room_updated (property_id, room_id, updated_at DESC)
-- Strictly zero cross-schema SQL foreign keys (obeying V14).
-- ============================================================================

-- 1. room.room operational_status column + backfill + CHECK + index
ALTER TABLE room.room
    ADD COLUMN IF NOT EXISTS operational_status VARCHAR(8) NOT NULL DEFAULT 'INS';

UPDATE room.room
   SET operational_status = CASE status
       WHEN 'OCCUPIED' THEN 'OC'
       WHEN 'OUT_OF_SERVICE' THEN 'OOO'
       ELSE 'INS'
   END;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint con
          JOIN pg_class c ON c.oid = con.conrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'room'
           AND c.relname = 'room'
           AND con.conname = 'chk_room_operational_status'
    ) THEN
        ALTER TABLE room.room
            ADD CONSTRAINT chk_room_operational_status
            CHECK (operational_status IN ('VD', 'VC', 'INS', 'OC', 'OD', 'OOO', 'OOS'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_room_property_op_status
    ON room.room (property_id, operational_status);

-- 2. room.room_status_update audit expansion + intra-schema backfill + CHECK + index
ALTER TABLE room.room_status_update
    ADD COLUMN IF NOT EXISTS property_id BIGINT NOT NULL DEFAULT 1;

UPDATE room.room_status_update rsu
   SET property_id = r.property_id
  FROM room.room r
 WHERE r.id = rsu.room_id
   AND rsu.property_id <> r.property_id;

ALTER TABLE room.room_status_update
    ADD COLUMN IF NOT EXISTS previous_operational_status VARCHAR(8);

ALTER TABLE room.room_status_update
    ADD COLUMN IF NOT EXISTS new_operational_status VARCHAR(8);

UPDATE room.room_status_update
   SET previous_operational_status = CASE previous_status
       WHEN 'OCCUPIED' THEN 'OC'
       WHEN 'OUT_OF_SERVICE' THEN 'OOO'
       ELSE 'INS'
   END
 WHERE previous_operational_status IS NULL;

UPDATE room.room_status_update
   SET new_operational_status = CASE new_status
       WHEN 'OCCUPIED' THEN 'OC'
       WHEN 'OUT_OF_SERVICE' THEN 'OOO'
       ELSE 'INS'
   END
 WHERE new_operational_status IS NULL;

ALTER TABLE room.room_status_update
    ALTER COLUMN update_reason TYPE VARCHAR(160);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint con
          JOIN pg_class c ON c.oid = con.conrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'room'
           AND c.relname = 'room_status_update'
           AND con.conname = 'chk_rsu_prev_op_status'
    ) THEN
        ALTER TABLE room.room_status_update
            ADD CONSTRAINT chk_rsu_prev_op_status
            CHECK (previous_operational_status IS NULL OR previous_operational_status IN ('VD', 'VC', 'INS', 'OC', 'OD', 'OOO', 'OOS'));
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint con
          JOIN pg_class c ON c.oid = con.conrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'room'
           AND c.relname = 'room_status_update'
           AND con.conname = 'chk_rsu_new_op_status'
    ) THEN
        ALTER TABLE room.room_status_update
            ADD CONSTRAINT chk_rsu_new_op_status
            CHECK (new_operational_status IS NULL OR new_operational_status IN ('VD', 'VC', 'INS', 'OC', 'OD', 'OOO', 'OOS'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_rsu_property_room_updated
    ON room.room_status_update (property_id, room_id, updated_at DESC);
