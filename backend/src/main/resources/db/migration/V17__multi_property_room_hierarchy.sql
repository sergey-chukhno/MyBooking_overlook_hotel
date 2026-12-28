-- ============================================================================
-- P4-W4-T01: Multi-Property Room Hierarchy & Composite Property-Room Uniqueness (V17)
-- ============================================================================
-- 1. Drops legacy global single-column UNIQUE constraint(s) on room.room(number).
-- 2. Adds composite UNIQUE (property_id, number) constraint so distinct
--    properties can independently operate room numbers such as "101".
-- 3. Adds physical hierarchy & suite specification columns:
--    building, wing, floor, area_sqm (> 0 when present), bed_configuration.
-- 4. Adds composite index idx_room_property_floor (property_id, building, floor).
-- 5. Backfills sensible hierarchy defaults for existing seeded rooms.
-- Strictly zero cross-schema SQL foreign keys (obeying V14).
-- ============================================================================

-- 1. Drop legacy single-column UNIQUE constraint(s) on room.room(number)
ALTER TABLE room.room DROP CONSTRAINT IF EXISTS uq_room_number;
ALTER TABLE room.room DROP CONSTRAINT IF EXISTS room_number_key;

DO $$
DECLARE
    v_constraint_name TEXT;
    v_number_attnum   SMALLINT;
BEGIN
    SELECT a.attnum
      INTO v_number_attnum
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'room'
       AND c.relname = 'room'
       AND a.attname = 'number'
       AND NOT a.attisdropped;

    IF v_number_attnum IS NOT NULL THEN
        FOR v_constraint_name IN
            SELECT con.conname
              FROM pg_constraint con
              JOIN pg_class c ON c.oid = con.conrelid
              JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'room'
               AND c.relname = 'room'
               AND con.contype = 'u'
               AND con.conkey = ARRAY[v_number_attnum]
        LOOP
            EXECUTE format('ALTER TABLE room.room DROP CONSTRAINT IF EXISTS %I', v_constraint_name);
        END LOOP;
    END IF;
END $$;

-- 2. Add composite UNIQUE (property_id, number) constraint
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint con
          JOIN pg_class c ON c.oid = con.conrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'room'
           AND c.relname = 'room'
           AND con.conname = 'uq_room_property_number'
    ) THEN
        ALTER TABLE room.room
            ADD CONSTRAINT uq_room_property_number UNIQUE (property_id, number);
    END IF;
END $$;

-- 3. Add physical hierarchy & suite specification columns
ALTER TABLE room.room ADD COLUMN IF NOT EXISTS building VARCHAR(64);
ALTER TABLE room.room ADD COLUMN IF NOT EXISTS wing VARCHAR(64);
ALTER TABLE room.room ADD COLUMN IF NOT EXISTS floor INTEGER;
ALTER TABLE room.room ADD COLUMN IF NOT EXISTS area_sqm NUMERIC(6, 2);
ALTER TABLE room.room ADD COLUMN IF NOT EXISTS bed_configuration VARCHAR(100);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint con
          JOIN pg_class c ON c.oid = con.conrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'room'
           AND c.relname = 'room'
           AND con.conname = 'chk_room_area_sqm_positive'
    ) THEN
        ALTER TABLE room.room
            ADD CONSTRAINT chk_room_area_sqm_positive
            CHECK (area_sqm IS NULL OR area_sqm > 0);
    END IF;
END $$;

-- 4. Composite hierarchy lookup index
CREATE INDEX IF NOT EXISTS idx_room_property_floor
    ON room.room (property_id, building, floor);

-- 5. Idempotent backfill for existing seeded rooms
UPDATE room.room
   SET building = 'Main Lodge'
 WHERE building IS NULL;

UPDATE room.room
   SET floor = CASE
       WHEN number ~ '^[1-9][0-9]{2}$' THEN CAST(SUBSTRING(number FROM 1 FOR 1) AS INTEGER)
       WHEN number ~ '^[1-9][0-9]{3}$' THEN CAST(SUBSTRING(number FROM 1 FOR 2) AS INTEGER)
       ELSE NULL
   END
 WHERE floor IS NULL
   AND (number ~ '^[1-9][0-9]{2}$' OR number ~ '^[1-9][0-9]{3}$');
