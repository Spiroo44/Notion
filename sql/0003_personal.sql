CREATE TABLE `personal` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`due` text NOT NULL,
	`priority` text NOT NULL,
	`done` integer DEFAULT 0 NOT NULL,
	`links` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created` integer NOT NULL,
	`updated` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `personal_account` ON `personal` (`owner`,`updated`);