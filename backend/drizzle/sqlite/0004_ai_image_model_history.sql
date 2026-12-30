CREATE TABLE `ai_image_models` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text DEFAULT 'AI图生花饽饽' NOT NULL,
	`glb_url` text NOT NULL,
	`source_image_url` text DEFAULT '' NOT NULL,
	`provider` text DEFAULT 'placeholder' NOT NULL,
	`is_placeholder` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_image_models_user_created_idx` ON `ai_image_models` (`user_id`,`created_at`);
