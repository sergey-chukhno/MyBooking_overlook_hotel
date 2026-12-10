-- ============================================================================
-- P4-W1-T01: PostgreSQL 7-Schema Bounded-Context Isolation
-- ============================================================================
-- Creates 7 isolated domain schemas (auth, work, room, booking, event,
-- loyalty, feedback) and atomically relocates all 24 physical application
-- tables (23 JPA entities + room_equipment join table) out of public.
--
-- PostgreSQL ALTER TABLE ... SET SCHEMA automatically relocates each table's
-- owned sequences, indexes, and constraints without losing data or altering
-- V1..V12 migration checksums. flyway_schema_history remains in public.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS work;
CREATE SCHEMA IF NOT EXISTS room;
CREATE SCHEMA IF NOT EXISTS booking;
CREATE SCHEMA IF NOT EXISTS event;
CREATE SCHEMA IF NOT EXISTS loyalty;
CREATE SCHEMA IF NOT EXISTS feedback;

-- 1. auth schema (2 tables)
ALTER TABLE public.app_user SET SCHEMA auth;
ALTER TABLE public.notification_preference SET SCHEMA auth;

-- 2. work schema (8 tables)
ALTER TABLE public.employee SET SCHEMA work;
ALTER TABLE public.employee_task SET SCHEMA work;
ALTER TABLE public.employee_training SET SCHEMA work;
ALTER TABLE public.leave_request SET SCHEMA work;
ALTER TABLE public.shift SET SCHEMA work;
ALTER TABLE public.training SET SCHEMA work;
ALTER TABLE public.announcement SET SCHEMA work;
ALTER TABLE public.announcement_reply SET SCHEMA work;

-- 3. room schema (6 tables)
ALTER TABLE public.room SET SCHEMA room;
ALTER TABLE public.room_photo SET SCHEMA room;
ALTER TABLE public.room_status_update SET SCHEMA room;
ALTER TABLE public.equipment SET SCHEMA room;
ALTER TABLE public.room_equipment SET SCHEMA room;
ALTER TABLE public.installation SET SCHEMA room;

-- 4. booking schema (1 table)
ALTER TABLE public.reservation SET SCHEMA booking;

-- 5. event schema (3 tables)
ALTER TABLE public.event SET SCHEMA event;
ALTER TABLE public.event_booking SET SCHEMA event;
ALTER TABLE public.event_notification SET SCHEMA event;

-- 6. loyalty schema (2 tables)
ALTER TABLE public.loyalty_account SET SCHEMA loyalty;
ALTER TABLE public.loyalty_transaction SET SCHEMA loyalty;

-- 7. feedback schema (2 tables)
ALTER TABLE public.feedback SET SCHEMA feedback;
ALTER TABLE public.feedback_reply SET SCHEMA feedback;
