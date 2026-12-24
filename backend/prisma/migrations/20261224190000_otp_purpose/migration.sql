CREATE TYPE "OtpPurpose" AS ENUM ('LOGIN', 'SIGNUP');

ALTER TABLE "otp_verifications"
ADD COLUMN "purpose" "OtpPurpose" NOT NULL DEFAULT 'LOGIN';
