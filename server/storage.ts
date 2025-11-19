// Database storage operations for user management
import {
  users,
  type User,
  type UpsertUser,
} from "../db/schema";
import { db } from "../db/index";
import { eq } from "drizzle-orm";

// Interface for storage operations
export interface IStorage {
  // User operations
  getUser(id: string): Promise<User | undefined>;
  upsertUser(user: UpsertUser): Promise<User>;
  updateUserStripeCustomer(id: string, stripeCustomerId: string): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  // User operations

  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    // Set default month start for new users
    const monthStart = getMonthStamp();
    
    const [user] = await db
      .insert(users)
      .values({
        ...userData,
        monthStart,
        includedRemaining: 100,
        includedUsedThisMonth: 0,
        extraUsedThisMonth: 0,
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          email: userData.email,
          displayName: userData.displayName,
          profileImageUrl: userData.profileImageUrl,
          updatedAt: new Date(),
        },
      })
      .returning();
    return user;
  }

  async updateUserStripeCustomer(id: string, stripeCustomerId: string): Promise<void> {
    await db
      .update(users)
      .set({ stripeCustomerId, updatedAt: new Date() })
      .where(eq(users.id, id));
  }

  async acceptTerms(id: string): Promise<User> {
    const [user] = await db
      .update(users)
      .set({
        termsAccepted: true,
        termsAcceptedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();
    
    if (!user) {
      throw new Error(`Failed to update terms acceptance for user ${id}`);
    }
    
    return user;
  }
}

// Get current month stamp (YYYY-MM)
function getMonthStamp() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

// Singleton instance
export const storage = new DatabaseStorage();
