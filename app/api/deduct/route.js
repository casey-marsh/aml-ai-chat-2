import { NextResponse } from "next/server";
import { deductCredit, reportUsageToStripe, getOrCreateUser } from "@/creditManager";

export async function POST(req) {
  try {
    const body = await req.json();
    const userId = body.userId;

    if (!userId) {
      return NextResponse.json({ error: "Missing userId" }, { status: 400 });
    }

    // Get user record
    const user = await getOrCreateUser(userId);

    // Deduct 1 credit
    const result = await deductCredit(userId);

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, message: result.message },
        { status: 403 }
      );
    }

    // If usage exceeds free 100 credits → report extra usage to Stripe
    if (user.usageCount >= 100) {
      await reportUsageToStripe(userId, 1);
    }

    return NextResponse.json({
      ok: true,
      remaining: result.remaining,
      message: "Credit deducted",
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
