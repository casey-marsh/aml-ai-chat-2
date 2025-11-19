import { sql } from 'drizzle-orm';
import {
  index,
  jsonb,
  pgTable,
  text,
  integer,
  timestamp,
  varchar,
  boolean,
} from "drizzle-orm/pg-core";

// Session storage table for Replit Auth
// (IMPORTANT) This table is mandatory for Replit Auth, don't drop it.
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// User storage table - combines Supabase Auth fields with subscription tracking
export const users = pgTable("users", {
  // Supabase Auth required fields
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: varchar("email").unique(),
  displayName: varchar("display_name"),
  profileImageUrl: varchar("profile_image_url"),
  
  // Subscription & billing fields
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  stripeMeteredSubscriptionItemId: text("stripe_metered_subscription_item_id"), // Metered subscription item ID for token usage reporting
  subscriptionStatus: text("subscription_status"), // "active", "canceled", "past_due", etc.
  plan: text("plan"), // "standard" (50,000 tokens) or "premium" (120,000 tokens)
  hasPaymentMethod: boolean("has_payment_method").default(false).notNull(),
  termsAccepted: boolean("terms_accepted").default(false).notNull(),
  termsAcceptedAt: timestamp("terms_accepted_at"),
  
  // Usage tracking (token-based)
  includedRemaining: integer("included_remaining").default(0).notNull(),
  includedUsedThisMonth: integer("included_used_this_month").default(0).notNull(),
  extraUsedThisMonth: integer("extra_used_this_month").default(0).notNull(),
  monthStart: text("month_start").notNull().default(sql`to_char(CURRENT_DATE, 'YYYY-MM')`),
  
  // Timestamps
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Usage logs for audit trail
export const usageLogs = pgTable("usage_logs", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
  type: text("type").notNull(), // "free", "included", or "extra"
  month: text("month").notNull(),
});

// Threads table for chat history
export const threads = pgTable("threads", {
  id: text("id").primaryKey(), // Thread ID
  userId: text("user_id").notNull().references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastMessageAt: timestamp("last_message_at").defaultNow().notNull(),
  preview: text("preview"), // First user message or preview text
  vectorStoreId: text("vector_store_id"), // OpenAI vector store ID for uploaded documents (temporary)
});

// Messages table for storing conversation history
export const messages = pgTable("messages", {
  id: text("id").primaryKey(), // Message ID
  threadId: text("thread_id").notNull().references(() => threads.id),
  userId: text("user_id").notNull().references(() => users.id),
  role: text("role").notNull(), // "user" or "assistant"
  content: text("content").notNull(),
  citations: jsonb("citations"), // Array of file citations from file search tool
  tokenCount: integer("token_count"), // Actual tokens from OpenAI API
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Official source documents table for citation formatting
export const sources = pgTable("sources", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(), // Display name for citations (e.g., "AML/CFT Act 2009")
  url: text("url").notNull(), // Official URL for the document
  displayOrder: integer("display_order").default(0).notNull(), // For ordering in the list
  isActive: boolean("is_active").default(true).notNull(), // Allow disabling without deleting
  vectorStoreFileId: text("vector_store_file_id"), // OpenAI file ID in the vector store
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Type exports
export type UpsertUser = typeof users.$inferInsert;
export type User = typeof users.$inferSelect;
export type UsageLog = typeof usageLogs.$inferSelect;
export type InsertUsageLog = typeof usageLogs.$inferInsert;
export type Thread = typeof threads.$inferSelect;
export type InsertThread = typeof threads.$inferInsert;
export type Message = typeof messages.$inferSelect;
export type InsertMessage = typeof messages.$inferInsert;
export type Source = typeof sources.$inferSelect;
export type InsertSource = typeof sources.$inferInsert;
