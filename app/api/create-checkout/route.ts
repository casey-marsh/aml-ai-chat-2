import { NextResponse } from "next/server";
import Stripe from "stripe";
import { STRIPE_PRICE_IDS } from "@/lib/stripe-config";

const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!stripe) {
    console.error("[create-checkout] Stripe not configured");
    return NextResponse.json(
      { error: "Stripe not configured" },
      { status: 500 }
    );
  }

  try {
    const body = await request.json();
    const { email, plan = "standard" } = body;

    if (!email) {
      return NextResponse.json(
        { error: "Email is required" },
        { status: 400 }
      );
    }

    if (plan !== "standard" && plan !== "premium") {
      return NextResponse.json(
        { error: "Invalid plan selection" },
        { status: 400 }
      );
    }

    console.log(`[create-checkout] Creating checkout for: ${email}`);

    let customer;
    const existingCustomers = await stripe.customers.list({
      email: email,
      limit: 1,
    });

    if (existingCustomers.data.length > 0) {
      customer = existingCustomers.data[0];
      console.log(`[create-checkout] Found existing customer: ${customer.id}`);
    } else {
      customer = await stripe.customers.create({
        email: email,
      });
      console.log(`[create-checkout] Created new customer: ${customer.id}`);
    }

    const monthlyPriceId = STRIPE_PRICE_IDS[plan as "standard" | "premium"].monthly;
    const meteredPriceId = STRIPE_PRICE_IDS.metered.priceId;

    const session = await stripe.checkout.sessions.create({
      customer: customer.id,
      mode: "subscription",
      line_items: [
        {
          price: monthlyPriceId,
          quantity: 1,
        },
        {
          price: meteredPriceId,
        },
      ],
      success_url: `${process.env.NEXT_PUBLIC_BASE_URL || "https://example.com"}/success`,
      cancel_url: `${process.env.NEXT_PUBLIC_BASE_URL || "https://example.com"}/cancel`,
    });

    console.log(`[create-checkout] Created checkout session: ${session.id}`);
    console.log(`[create-checkout] Checkout URL: ${session.url}`);

    return NextResponse.json({
      url: session.url,
    });
  } catch (error: any) {
    console.error("[create-checkout] Error creating checkout:", error);
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }
}
