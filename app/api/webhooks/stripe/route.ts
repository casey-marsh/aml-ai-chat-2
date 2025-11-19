import { NextResponse } from "next/server";
import { headers } from "next/headers";
import Stripe from "stripe";
import { db } from "@/db/index";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getPlanByPriceId, getIncludedTokens, STRIPE_PRICE_IDS } from "@/lib/stripe-config";

const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!stripe) {
    console.error("[stripe-webhook] Stripe not configured");
    return NextResponse.json(
      { error: "Stripe not configured" },
      { status: 500 }
    );
  }

  // Read body as text for Stripe signature verification
  const body = await request.text();
  const headersList = await headers();
  const signature = headersList.get("stripe-signature");

  // Debug logging
  console.log("[stripe-webhook] Received webhook request");
  console.log("[stripe-webhook] Body length:", body.length);
  console.log("[stripe-webhook] Has signature:", !!signature);
  console.log("[stripe-webhook] Has webhook secret:", !!process.env.STRIPE_WEBHOOK_SECRET);
  
  if (!signature) {
    console.error("[stripe-webhook] No signature provided");
    return NextResponse.json(
      { error: "No signature provided" },
      { status: 400 }
    );
  }

  let event: Stripe.Event;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const skipVerification = process.env.STRIPE_SKIP_WEBHOOK_VERIFICATION === "true";

  try {
    if (skipVerification) {
      // DEVELOPMENT ONLY: Skip signature verification
      console.warn("[stripe-webhook] ⚠️  SKIPPING SIGNATURE VERIFICATION (DEVELOPMENT MODE)");
      event = JSON.parse(body);
    } else if (webhookSecret) {
      // Production: Verify signature
      event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
      console.log("[stripe-webhook] ✓ Signature verified successfully");
    } else {
      // No secret configured
      console.warn("[stripe-webhook] WARNING: No webhook secret - skipping verification");
      event = JSON.parse(body);
    }
  } catch (err: any) {
    console.error("[stripe-webhook] ❌ Signature verification failed:", err.message);
    console.error("[stripe-webhook] Secret starts with:", webhookSecret?.substring(0, 10) + "...");
    console.error("[stripe-webhook] Body preview:", body.substring(0, 100) + "...");
    
    // If skip verification is enabled, try to parse anyway
    if (skipVerification) {
      console.warn("[stripe-webhook] Attempting to parse despite verification failure...");
      try {
        event = JSON.parse(body);
      } catch (parseErr: any) {
        return NextResponse.json(
          { error: `Failed to parse webhook body: ${parseErr.message}` },
          { status: 400 }
        );
      }
    } else {
      return NextResponse.json(
        { error: `Webhook signature verification failed: ${err.message}` },
        { status: 400 }
      );
    }
  }

  console.log(`[stripe-webhook] Received event: ${event.type}`);

  try {
    // Handle subscription created event
    if (event.type === "customer.subscription.created") {
      const subscription = event.data.object as Stripe.Subscription;
      
      console.log(`[stripe-webhook] Processing new subscription: ${subscription.id}`);

      // Get customer details
      const customerId = subscription.customer as string;
      const customer = await stripe.customers.retrieve(customerId);

      if (customer.deleted) {
        console.error("[stripe-webhook] Customer was deleted");
        return NextResponse.json({ received: true });
      }

      console.log(`[stripe-webhook] Customer: ${customerId}`);

      // Find user by Stripe customer ID
      let [user] = await db
        .select()
        .from(users)
        .where(eq(users.stripeCustomerId, customerId));

      // Fallback: Try to find by email if customer ID not found (race condition protection)
      if (!user) {
        const email = customer.email;
        if (email) {
          [user] = await db
            .select()
            .from(users)
            .where(eq(users.email, email));
          
          if (user) {
            // Link the customer ID since it wasn't set yet
            await db
              .update(users)
              .set({ stripeCustomerId: customerId })
              .where(eq(users.id, user.id));
            console.log(`[stripe-webhook] Linked Stripe customer ${customerId} to user ${user.id} via email fallback`);
          }
        }
      }

      if (!user) {
        console.error(`[stripe-webhook] No user found with stripeCustomerId: ${customerId} or email: ${customer.email}`);
        return NextResponse.json({ received: true });
      }

      // Detect which plan was purchased and find metered subscription item
      let plan: "standard" | "premium" | null = null;
      let meteredSubscriptionItemId: string | null = user.stripeMeteredSubscriptionItemId;
      const items = subscription.items.data;
      const meteredPriceId = STRIPE_PRICE_IDS.metered.priceId;
      
      if (!meteredPriceId) {
        console.error(`[stripe-webhook] STRIPE_METERED_PRICE_ID not configured`);
      }
      
      for (const item of items) {
        const priceId = item.price.id;
        const detectedPlan = getPlanByPriceId(priceId);
        if (detectedPlan) {
          plan = detectedPlan;
        }
        
        // Check if this is the metered price (only update if found)
        if (meteredPriceId && priceId === meteredPriceId) {
          meteredSubscriptionItemId = item.id;
          console.log(`[stripe-webhook] Found metered subscription item: ${meteredSubscriptionItemId}`);
        }
      }

      // Default to standard if plan couldn't be detected
      if (!plan) {
        console.warn(`[stripe-webhook] Could not detect plan from subscription items, defaulting to standard`);
        plan = "standard";
      }

      const includedTokens = getIncludedTokens(plan);
      console.log(`[stripe-webhook] Detected plan: ${plan} with ${includedTokens} included tokens`);

      // Update user with subscription details
      await db
        .update(users)
        .set({
          stripeSubscriptionId: subscription.id,
          stripeMeteredSubscriptionItemId: meteredSubscriptionItemId,
          subscriptionStatus: subscription.status,
          plan,
          includedRemaining: includedTokens,
          includedUsedThisMonth: 0,
          extraUsedThisMonth: 0,
          monthStart: new Date().toISOString().slice(0, 7),
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      console.log(`[stripe-webhook] Activated ${plan} subscription for user: ${user.id}`);

      return NextResponse.json({
        received: true,
        message: "Subscription activated",
        userId: user.id,
        customerId,
      });
    }

    // Handle subscription updated event
    if (event.type === "customer.subscription.updated") {
      const subscription = event.data.object as Stripe.Subscription;
      const customerId = subscription.customer as string;
      
      // Find user by Stripe customer ID
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.stripeCustomerId, customerId));

      if (!user) {
        console.error(`[stripe-webhook] No user found with stripeCustomerId: ${customerId}`);
        return NextResponse.json({ received: true });
      }

      // Detect plan changes and metered subscription item
      let plan: "standard" | "premium" | null = null;
      let meteredSubscriptionItemId: string | null = user.stripeMeteredSubscriptionItemId;
      const items = subscription.items.data;
      const meteredPriceId = STRIPE_PRICE_IDS.metered.priceId;
      
      for (const item of items) {
        const priceId = item.price.id;
        const detectedPlan = getPlanByPriceId(priceId);
        if (detectedPlan) {
          plan = detectedPlan;
        }
        
        // Check if this is the metered price (only update if found)
        if (meteredPriceId && priceId === meteredPriceId) {
          meteredSubscriptionItemId = item.id;
        }
      }

      // If plan changed, update credits accordingly
      if (plan && plan !== user.plan) {
        const includedTokens = getIncludedTokens(plan);
        console.log(`[stripe-webhook] Plan changed from ${user.plan} to ${plan}, updating credits to ${includedTokens} tokens`);
        
        await db
          .update(users)
          .set({
            subscriptionStatus: subscription.status,
            stripeMeteredSubscriptionItemId: meteredSubscriptionItemId,
            plan,
            includedRemaining: includedTokens,
            includedUsedThisMonth: 0,
            extraUsedThisMonth: 0,
            monthStart: new Date().toISOString().slice(0, 7),
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id));
      } else {
        // Just update status and metered item if plan hasn't changed
        await db
          .update(users)
          .set({
            subscriptionStatus: subscription.status,
            stripeMeteredSubscriptionItemId: meteredSubscriptionItemId,
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id));
      }

      console.log(`[stripe-webhook] Updated subscription status for user ${user.id} to ${subscription.status}`);
      return NextResponse.json({ received: true });
    }

    // Handle subscription deleted event
    if (event.type === "customer.subscription.deleted") {
      const subscription = event.data.object as Stripe.Subscription;
      const customerId = subscription.customer as string;
      
      // Find user by Stripe customer ID
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.stripeCustomerId, customerId));

      if (!user) {
        console.error(`[stripe-webhook] No user found with stripeCustomerId: ${customerId}`);
        return NextResponse.json({ received: true });
      }

      // Mark subscription as canceled
      await db
        .update(users)
        .set({
          subscriptionStatus: "canceled",
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      console.log(`[stripe-webhook] Subscription canceled for user: ${user.id}`);
      return NextResponse.json({ received: true });
    }

    // Log other events but don't process
    console.log(`[stripe-webhook] Unhandled event type: ${event.type}`);
    return NextResponse.json({ received: true });

  } catch (error: any) {
    console.error("[stripe-webhook] Error processing webhook:", error);
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }
}

// GET endpoint for testing
export async function GET() {
  return NextResponse.json({
    message: "Stripe webhook endpoint",
    listening: [
      "customer.subscription.created",
      "customer.subscription.updated",
      "customer.subscription.deleted",
    ],
    status: stripe ? "configured" : "not_configured",
  });
}
