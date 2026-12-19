-- Store plans (#397): FREE or PREMIUM with the day the period ends. Nothing is hidden, limited or charged when it ends.
--
-- 1. plan, plan_ends_on: a new store is FREE for one calendar month from its join day (Asia/Baku). The application
--    sets both (StorePlanPeriod); the defaults serve the previous version while a deploy runs.
-- 2. plan_ending_notice_for, plan_ended_notice_for: the end date the admins were already told about ("ends soon",
--    "ended"), so each notice is sent once per end date, and again after an admin moves the date.
-- 3. plan_requested_at: the seller asked for PREMIUM and waits for the team; null when nothing is open. An admin who
--    saves the plan closes it.

ALTER TABLE stores
    ADD COLUMN plan                   TEXT NOT NULL DEFAULT 'FREE',
    ADD COLUMN plan_ends_on           DATE NOT NULL
        DEFAULT ((now() AT TIME ZONE 'Asia/Baku')::date + INTERVAL '1 month')::date,
    ADD COLUMN plan_requested_at      TIMESTAMPTZ,
    ADD COLUMN plan_ending_notice_for DATE,
    ADD COLUMN plan_ended_notice_for  DATE,
    ADD CONSTRAINT stores_plan CHECK (plan IN ('FREE', 'PREMIUM'));

-- Existing stores: the same month, from their own join day.
UPDATE stores
SET plan_ends_on = ((created_at AT TIME ZONE 'Asia/Baku')::date + INTERVAL '1 month')::date;
