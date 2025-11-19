"use server";

import { getAllUsers } from "@/creditManager";
import Stripe from "stripe";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getOrCreateUser } from "@/creditManager";
import { isAuthenticated } from "../login/actions";

const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

export async function getAllUsersAction() {
  const authenticated = await isAuthenticated();
  if (!authenticated) {
    throw new Error("Unauthorized - admin access required");
  }

  return await getAllUsers();
}

export async function linkUserAction(
  wixMemberId: string,
  email: string,
  name?: string
) {
  const authenticated = await isAuthenticated();
  if (!authenticated) {
    throw new Error("Unauthorized - admin access required");
  }

  if (!stripe) {
    throw new Error("Stripe is not configured");
  }

  if (!wixMemberId || !email) {
    throw new Error("wixMemberId and email are required");
  }

  // Get or create user in our database
  const user = await getOrCreateUser(wixMemberId);

  // Check if user already has a Stripe customer
  if (user.stripeCustomerId) {
    throw new Error(
      `User already linked to Stripe customer: ${user.stripeCustomerId}`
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

  return {
    success: true,
    wixMemberId,
    stripeCustomerId: customer.id,
  };
}
