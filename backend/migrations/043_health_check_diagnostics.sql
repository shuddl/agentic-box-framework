-- 043_health_check_diagnostics.sql
-- Adds error_reason column to health_checks for failure type differentiation.
-- Previously all failures were status_code=0 with no way to distinguish
-- between timeout, DNS failure, network error, or TLS error.

ALTER TABLE health_checks ADD COLUMN error_reason TEXT;
