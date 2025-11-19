import { db } from "./db/index";
import { users, usageLogs } from "./db/schema";
import { eq, and, sql } from "drizzle-orm";
import Stripe from "stripe";
import { getIncludedTokens } from "./lib/stripe-config.js";

// Initialize Stripe (only if key is provided)
let stripe = null;
if (process.env.STRIPE_SECRET_KEY) {
  stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
}

// Token-based freemium model:
// - Free tier: 1,000 output tokens/month for authenticated users (no charge)
// - Standard tier: $40 NZD/month for 50,000 included tokens + $0.68 NZD per 1,000 extra tokens
// - Premium tier: $100 NZD/month for 120,000 included tokens + $0.68 NZD per 1,000 extra tokens
export const FREE_TIER_LIMIT = 1000;

// Get current month stamp (YYYY-MM)
function getMonthStamp() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

// ======================
// AUTHENTICATED USER TRACKING
// ======================

/**
 * Get or create authenticated user in database
 * @param {string} userId - Replit Auth user ID
 * @returns {Promise<Object>} User record
 */
async function getOrCreateUser(userId) {
  // Try to get existing user
  const existingUsers = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (existingUsers.length > 0) {
    return existingUsers[0];
  }

  // User should already exist from Replit Auth upsert
  // But if somehow they don't, return null
  console.warn(`[CreditManager] User ${userId} not found in database`);
  return null;
}

/**
 * Refresh monthly credits if new month (atomic check)
 * @param {string} userId - User ID
 * @returns {Promise<Object|null>} Updated user record if refresh occurred, null otherwise
 */
async function refreshMonthlyCreditsIfNeeded(userId) {
  const monthNow = getMonthStamp();
  
  // Fetch user to check subscription status
  const user = await getOrCreateUser(userId);
  if (!user) return null;
  
  // Determine token quota based on subscription status and plan
  // Free tier: 1,000 tokens/month
  // Paid tier: 50,000 tokens/month (standard) or 120,000 tokens/month (premium)
  const hasActiveSubscription = user.subscriptionStatus === "active";
  const creditsToGrant = hasActiveSubscription ? getIncludedTokens(user.plan) : FREE_TIER_LIMIT;
  
  // Atomic monthly reset: only update if month has changed
  const result = await db
    .update(users)
    .set({
      includedRemaining: creditsToGrant,
      monthStart: monthNow,
      includedUsedThisMonth: 0,
      extraUsedThisMonth: 0,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(users.id, userId),
        sql`${users.monthStart} != ${monthNow}`
      )
    )
    .returning();

  return result.length > 0 ? result[0] : null;
}

/**
 * Log usage record for audit trail
 * @param {string} userId - User ID (or sessionId for anonymous)
 * @param {"free" | "included" | "extra"} type - Usage type
 */
async function logUsage(userId, type) {
  const month = getMonthStamp();
  const usageId = `${userId}:${month}:${Date.now()}:${Math.random().toString(36).substr(2, 9)}`;

  await db.insert(usageLogs).values({
    id: usageId,
    userId,
    type,
    month,
  });
}

/**
 * Track authenticated user token usage - ATOMIC
 * Uses atomic SQL operations to prevent race conditions
 * Always allows requests if subscription is active, tracks included vs extra usage
 * Reports extra usage to Stripe Billing Meters for metered billing
 * @param {string} userId - Replit Auth user ID
 * @param {number} tokenCount - Number of output tokens used
 * @returns {Promise<{ok: boolean, type: string, includedRemaining: number, includedUsed: number, extraUsed: number, requiresSubscription: boolean}>}
 */
export async function trackAuthenticatedRequest(userId, tokenCount = 0) {
  let user = await getOrCreateUser(userId);
  
  if (!user) {
    console.error(`[CreditManager] Cannot track request for non-existent user ${userId}`);
    return {
      ok: false,
      type: "error",
      includedRemaining: 0,
      includedUsed: 0,
      extraUsed: 0,
      requiresSubscription: true,
    };
  }

  // Refresh monthly credits if new month (atomic), use returned record if refresh occurred
  const refreshedUser = await refreshMonthlyCreditsIfNeeded(userId);
  if (refreshedUser) {
    user = refreshedUser;
  }

  // Unified token tracking for both free and paid tier
  // Free tier (no subscription): includedRemaining = 1,000 tokens
  // Paid tier (active subscription): includedRemaining = 50,000 (standard) or 120,000 (premium) tokens
  
  const hasActiveSubscription = user.subscriptionStatus === "active";

  // FREE TIER: Block if quota exhausted (no overage allowed)
  if (!hasActiveSubscription && user.includedRemaining <= 0) {
    return {
      ok: false,
      type: "free_tier_limit",
      includedRemaining: 0,
      includedUsed: user.includedUsedThisMonth,
      extraUsed: 0,
      requiresSubscription: true,
      requiresPaymentMethod: false,
    };
  }

  // ATOMIC: Single SQL UPDATE with CTE to calculate exact tokens consumed
  // Uses CTE to capture PRE-UPDATE values, compute deltas, then update atomically
  // This ensures concurrency-safe Stripe metering with correct per-request billing
  
  const rawResult = await db.execute(sql`
    WITH current_state AS (
      SELECT 
        included_remaining,
        included_used_this_month,
        extra_used_this_month,
        subscription_status,
        stripe_customer_id,
        stripe_metered_subscription_item_id,
        -- Calculate tokens from included (using PRE-UPDATE value, clamped to prevent negatives)
        CASE 
          WHEN ${hasActiveSubscription} THEN LEAST(GREATEST(included_remaining, 0), ${tokenCount})
          ELSE ${tokenCount}
        END AS tokens_from_included,
        -- Calculate tokens from overage (using PRE-UPDATE value, clamped to prevent negatives)
        CASE 
          WHEN ${hasActiveSubscription} THEN GREATEST(0, ${tokenCount} - GREATEST(included_remaining, 0))
          ELSE 0
        END AS tokens_from_extra
      FROM users
      WHERE id = ${userId}
      FOR UPDATE
    )
    UPDATE users
    SET 
      included_remaining = users.included_remaining - (SELECT tokens_from_included FROM current_state),
      included_used_this_month = users.included_used_this_month + (SELECT tokens_from_included FROM current_state),
      extra_used_this_month = users.extra_used_this_month + (SELECT tokens_from_extra FROM current_state),
      updated_at = NOW()
    FROM current_state
    WHERE users.id = ${userId}
    RETURNING 
      users.id AS id,
      users.included_remaining AS "includedRemaining",
      users.included_used_this_month AS "includedUsedThisMonth",
      users.extra_used_this_month AS "extraUsedThisMonth",
      users.subscription_status AS "subscriptionStatus",
      users.stripe_customer_id AS "stripeCustomerId",
      users.stripe_metered_subscription_item_id AS "stripeMeteredSubscriptionItemId",
      current_state.tokens_from_included AS "tokensFromIncluded",
      current_state.tokens_from_extra AS "tokensFromExtra"
  `);
  
  const result = rawResult?.rows || [];

  if (result.length === 0) {
    console.error(`[CreditManager] Failed to update token usage for ${userId}`);
    return {
      ok: false,
      type: "error",
      includedRemaining: 0,
      includedUsed: 0,
      extraUsed: 0,
      requiresSubscription: false,
    };
  }

  const updatedUser = result[0];
  
  // Extract the SQL-calculated tokens consumed in THIS request (fully concurrency-safe)
  // These values were computed atomically during the UPDATE using current column values
  const tokensFromIncluded = updatedUser.tokensFromIncluded;
  const tokensFromExtra = updatedUser.tokensFromExtra;
  
  // Determine usage type based on where tokens were consumed
  let usageType;
  if (tokensFromExtra > 0) {
    usageType = "extra";
    await logUsage(userId, "extra");
  } else {
    usageType = hasActiveSubscription ? "included" : "free";
    await logUsage(userId, usageType);
  }

  // Report extra tokens to Stripe with error handling
  // Uses SQL-calculated value - fully concurrency-safe, no race conditions
  if (tokensFromExtra > 0 && updatedUser.stripeCustomerId && updatedUser.stripeMeteredSubscriptionItemId) {
    try {
      await reportUsageToStripe(updatedUser.stripeCustomerId, updatedUser.stripeMeteredSubscriptionItemId, tokensFromExtra);
    } catch (error) {
      console.error(`[CreditManager] Failed to report ${tokensFromExtra} tokens to Stripe:`, error.message);
    }
  }

  // FREE TIER: If quota just exhausted, allow THIS message but signal limit reached
  if (!hasActiveSubscription && updatedUser.includedRemaining <= 0) {
    return {
      ok: true,  // Allow this final message to complete
      type: "free_tier_limit",
      includedRemaining: updatedUser.includedRemaining,
      includedUsed: updatedUser.includedUsedThisMonth,
      extraUsed: 0,
      limitReached: true,  // Signal that quota is exhausted
      requiresSubscription: true,
    };
  }

  return {
    ok: true,
    type: usageType,
    includedRemaining: updatedUser.includedRemaining,
    includedUsed: updatedUser.includedUsedThisMonth,
    extraUsed: updatedUser.extraUsedThisMonth,
    limitReached: false,
    requiresSubscription: false,
  };
}

/**
 * Get authenticated user usage stats
 * @param {string} userId - Replit Auth user ID
 * @returns {Promise<Object>} Usage statistics
 */
export async function getAuthenticatedUsage(userId) {
  let user = await getOrCreateUser(userId);
  
  if (!user) {
    return {
      userId,
      month: getMonthStamp(),
      includedUsed: 0,
      extraUsed: 0,
      includedRemaining: 0,
      totalRequests: 0,
      subscriptionStatus: null,
      stripeCustomerId: null,
    };
  }

  // Refresh if new month, use returned record if refresh occurred
  const refreshedUser = await refreshMonthlyCreditsIfNeeded(userId);
  if (refreshedUser) {
    user = refreshedUser;
  } else {
    // No refresh needed, fetch fresh data to ensure latest subscription status
    user = await getOrCreateUser(userId);
  }

  const month = getMonthStamp();

  return {
    userId,
    month,
    includedUsed: user.includedUsedThisMonth || 0,
    extraUsed: user.extraUsedThisMonth || 0,
    includedRemaining: user.includedRemaining || 0,
    totalRequests:
      (user.includedUsedThisMonth || 0) + (user.extraUsedThisMonth || 0),
    subscriptionStatus: user.subscriptionStatus,
    stripeCustomerId: user.stripeCustomerId,
    hasPaymentMethod: user.hasPaymentMethod || false,
    email: user.email,
  };
}

/**
 * Report extra token usage to Stripe Metered Billing ($0.68 NZD per 1,000 tokens)
 * @param {string} stripeCustomerId - Stripe customer ID
 * @param {string} subscriptionItemId - Metered subscription item ID
 * @param {number} tokenCount - Number of extra tokens to report
 * @returns {Promise<{reported: boolean, reason?: string, eventId?: string}>}
 */
async function reportUsageToStripe(stripeCustomerId, subscriptionItemId, tokenCount = 0) {
  if (!stripe) {
    console.warn(
      "[CreditManager] Stripe not configured - Add STRIPE_SECRET_KEY to environment"
    );
    return { reported: false, reason: "no_stripe_key" };
  }

  if (!stripeCustomerId) {
    console.warn(
      "[CreditManager] User has no Stripe customer ID - skipping usage report"
    );
    return { reported: false, reason: "no_customer_id" };
  }

  if (!subscriptionItemId) {
    console.warn(
      "[CreditManager] User has no metered subscription item ID - skipping usage report"
    );
    return { reported: false, reason: "no_subscription_item" };
  }

  try {
    // Use Stripe Billing Meters API to report token usage
    const result = await stripe.billing.meterEvents.create({
      event_name: "token_requests",
      payload: {
        value: tokenCount.toString(),
        stripe_customer_id: stripeCustomerId,
      },
    });

    console.log(
      `[CreditManager] Reported ${tokenCount} extra tokens for customer ${stripeCustomerId}`
    );
    return { reported: true, tokenCount, eventId: result.identifier };
  } catch (error) {
    console.error(
      `[CreditManager] Failed to report usage for customer ${stripeCustomerId}:`,
      error.message
    );
    return { reported: false, reason: "api_error", error: error.message };
  }
}

/**
 * Create or update Stripe customer for authenticated user
 * @param {string} userId - Replit Auth user ID
 * @param {string} email - User's email
 * @param {string} name - User's name (optional)
 * @returns {Promise<{success: boolean, customerId?: string}>}
 */
export async function createStripeCustomer(userId, email, name = null) {
  if (!stripe) {
    console.warn("[CreditManager] Stripe not configured");
    return { success: false, reason: "no_stripe_key" };
  }

  try {
    // Check if user already has a Stripe customer
    const existingUsers = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (existingUsers.length > 0 && existingUsers[0].stripeCustomerId) {
      console.log(
        `[CreditManager] User ${userId} already has Stripe customer ${existingUsers[0].stripeCustomerId}`
      );
      return {
        success: true,
        customerId: existingUsers[0].stripeCustomerId,
        existing: true,
      };
    }

    // Create new Stripe customer
    const customer = await stripe.customers.create({
      email,
      name: name || undefined,
      metadata: {
        replitUserId: userId,
        source: "freemium_signup",
      },
    });

    console.log(
      `[CreditManager] Created Stripe customer ${customer.id} for user ${userId}`
    );

    // Update user record with Stripe customer ID
    await db
      .update(users)
      .set({
        stripeCustomerId: customer.id,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    return {
      success: true,
      customerId: customer.id,
      existing: false,
    };
  } catch (error) {
    console.error(
      `[CreditManager] Failed to create Stripe customer for ${userId}:`,
      error.message
    );
    return { success: false, reason: "api_error", error: error.message };
  }
}

/**
 * Grant free tier credits when payment method is added
 * @param {string} userId - User ID
 * @returns {Promise<boolean>} Success status
 */
export async function grantFreeTierCredits(userId) {
  try {
    await db
      .update(users)
      .set({
        includedRemaining: FREE_TIER_LIMIT,
        includedUsedThisMonth: 0,
        extraUsedThisMonth: 0,
        monthStart: getMonthStamp(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    console.log(
      `[CreditManager] Granted ${FREE_TIER_LIMIT} free tier credits to user ${userId}`
    );
    return true;
  } catch (error) {
    console.error(
      `[CreditManager] Failed to grant free tier credits for ${userId}:`,
      error.message
    );
    return false;
  }
}

/**
 * Update user subscription status
 * Called by Stripe webhooks when subscription changes
 * @param {string} stripeCustomerId - Stripe customer ID
 * @param {string} status - Subscription status
 * @param {string} subscriptionId - Stripe subscription ID
 * @returns {Promise<boolean>} Success status
 */
export async function updateSubscriptionStatus(
  stripeCustomerId,
  status,
  subscriptionId
) {
  try {
    const usersToUpdate = await db
      .select()
      .from(users)
      .where(eq(users.stripeCustomerId, stripeCustomerId))
      .limit(1);

    if (usersToUpdate.length === 0) {
      console.warn(
        `[CreditManager] No user found with Stripe customer ${stripeCustomerId}`
      );
      return false;
    }

    // When subscription becomes active, grant the monthly included requests
    const updateData = {
      subscriptionStatus: status,
      stripeSubscriptionId: subscriptionId,
      updatedAt: new Date(),
    };

    if (status === "active") {
      updateData.includedRemaining = MONTHLY_INCLUDED_REQUESTS;
      updateData.includedUsedThisMonth = 0;
      updateData.extraUsedThisMonth = 0;
      updateData.monthStart = getMonthStamp();
      console.log(
        `[CreditManager] Granting ${MONTHLY_INCLUDED_REQUESTS} included requests for new subscriber ${stripeCustomerId}`
      );
    }

    await db
      .update(users)
      .set(updateData)
      .where(eq(users.stripeCustomerId, stripeCustomerId));

    console.log(
      `[CreditManager] Updated subscription status for customer ${stripeCustomerId}: ${status}`
    );
    return true;
  } catch (error) {
    console.error(
      `[CreditManager] Failed to update subscription status:`,
      error.message
    );
    return false;
  }
}
