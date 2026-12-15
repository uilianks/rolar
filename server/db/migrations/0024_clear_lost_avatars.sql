-- Profile photos used to be kept in Vercel Blob. From this version on only the "avatars" table is read, and
-- the few photos left in Blob were not copied: the store is deleted when this version is published. A
-- profile that still points to a photo the table does not have would show a broken image, so it goes
-- back to the initials. The person can send a new photo.
UPDATE "profiles" SET "avatar_url" = NULL WHERE "avatar_url" IS NOT NULL AND "user_id" NOT IN (SELECT "user_id" FROM "avatars");
