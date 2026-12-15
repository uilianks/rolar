ALTER TABLE "session" ADD COLUMN "kiosk_class_id" text;--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "kiosk_date" text;--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "kiosk_pin" text;--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "kiosk_failures" integer DEFAULT 0 NOT NULL;