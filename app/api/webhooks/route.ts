import { NextResponse } from 'next/server';

// DEPRECATED: This endpoint is maintained for backwards compatibility only.
// All Stripe webhooks should be configured to use /api/webhooks/stripe instead.
// This endpoint redirects to the proper handler.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  console.log('[webhook-redirect] Redirecting Stripe webhook from /api/webhooks to /api/webhooks/stripe');
  console.warn('[webhook-redirect] WARNING: Please update your Stripe webhook URL to use /api/webhooks/stripe');
  
  // Forward the request to the proper Stripe webhook handler
  const body = await req.text();
  const headers = new Headers(req.headers);
  
  // Create a new request to forward to the stripe handler
  const forwardRequest = new Request(
    new URL('/api/webhooks/stripe', req.url).toString(),
    {
      method: 'POST',
      headers,
      body,
    }
  );
  
  // Import and call the proper handler
  try {
    const { POST: stripeWebhookHandler } = await import('../webhooks/stripe/route');
    return await stripeWebhookHandler(forwardRequest);
  } catch (error: any) {
    console.error('[webhook-redirect] Error forwarding to stripe webhook:', error);
    return NextResponse.json(
      { error: 'Failed to process webhook', details: error.message },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    message: "Deprecated webhook endpoint - use /api/webhooks/stripe instead",
    redirect: "/api/webhooks/stripe",
  });
}
