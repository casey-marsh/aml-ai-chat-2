import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getOrCreateUser } from "@/creditManager";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

// Initialize Stripe
const stripe = process.env.STRIPE_SECRET_KEY 
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

export async function POST(request: Request) {
  try {
    // Authentication check
    const authHeader = request.headers.get("authorization");
    const adminKey = process.env.ADMIN_API_KEY;
    
    if (!adminKey || authHeader !== `Bearer ${adminKey}`) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    if (!stripe) {
      return NextResponse.json(
        { error: "Stripe is not configured" },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { wixMemberId, email, name } = body;

    if (!wixMemberId || !email) {
      return NextResponse.json(
        { error: "wixMemberId and email are required" },
        { status: 400 }
      );
    }

    // Get or create user in our database
    const user = await getOrCreateUser(wixMemberId);

    // Check if user already has a Stripe customer
    if (user.stripeCustomerId) {
      return NextResponse.json(
        { 
          error: "User already linked to Stripe",
          stripeCustomerId: user.stripeCustomerId,
          wixMemberId
        },
        { status: 400 }
      );
    }

    // Create Stripe customer
    const customer = await stripe.customers.create({
      email,
      name: name || undefined,
      metadata: {
        wixMemberId,
      },
    });

    // Update user record with Stripe customer ID and user info
    await db
      .update(users)
      .set({
        stripeCustomerId: customer.id,
        email,
        name: name || null,
        updatedAt: new Date(),
      })
      .where(eq(users.wixMemberId, wixMemberId));

    return NextResponse.json({
      success: true,
      wixMemberId,
      stripeCustomerId: customer.id,
      message: "User successfully linked to Stripe",
    });
  } catch (error) {
    console.error("Error linking user:", error);
    return NextResponse.json(
      { error: "Failed to link user to Stripe" },
      { status: 500 }
      );
  }
}
