-- PRD E (D-206): erasure completion marks the erased contact's pending sign-ups 'erased' and nulls their identifier.
ALTER TABLE "PendingSignup" DROP CONSTRAINT "PendingSignup_status";
ALTER TABLE "PendingSignup" ADD CONSTRAINT "PendingSignup_status" CHECK ("status" IN ('pending', 'confirmed', 'expired', 'erased'));
