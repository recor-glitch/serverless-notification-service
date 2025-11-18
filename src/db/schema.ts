import { pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// Enums
export const notificationType = pgEnum("notification_type", [
  "EMAIL",
  "SMS",
  "PUSH",
]);
export const notificationStatus = pgEnum("notification_status", [
  "PENDING",
  "SENT",
  "DELIVERED",
  "FAILED",
]);

// Tables
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  channel: notificationType("channel").notNull(),
  to: text("to").notNull(),
  template: text("template").notNull(),
  templateData: text("template_data"),
  status: notificationStatus("status").default("PENDING"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
