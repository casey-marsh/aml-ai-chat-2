# Stripe Metered Billing Setup Guide

This guide walks you through setting up Stripe metered billing for your ChatKit application.

## Pricing Model

- **Base Subscription**: $40/month (includes 100 requests)
- **Extra Usage**: $0.50 per request after the first 100

## Prerequisites

- Active Stripe account
- Stripe Secret Key (available in your Stripe Dashboard)

## Setup Steps

### 1. Create a Billing Meter in Stripe

1. Log in to your [Stripe Dashboard](https://dashboard.stripe.com)
2. Navigate to **Billing > Meters**
3. Click **Create meter**
4. Configure the meter:
   - **Meter name**: `Extra Queries` (internal display name)
   - **Event name**: `extra_queries` (must match code exactly!)
   - **Aggregation method**: **Sum** (totals up all usage values)
5. Click **Save**

### 2. Create a Product for Extra Usage

1. Go to **Product Catalog** in Stripe Dashboard
2. Click **Add product**
3. Configure the product:
   - **Product name**: `ChatKit Extra Requests`
   - **Description**: `Additional chat requests beyond 100 included requests`
4. Under **Pricing**:
   - Click **More pricing options**
   - Select **Usage-based**
   - Choose **Per unit**
   - Set **Unit amount**: `$0.50` USD
   - **Billing period**: Monthly
   - **Select meter**: Choose the `chatkit_extra_request` meter you created
5. Click **Save product**

Note the **Price ID** (starts with `price_`) - you'll need this for subscriptions.

### 3. Create a Base Subscription Product (Optional)

If you want a $40/month base subscription that includes 100 requests:

1. Go to **Product Catalog** > **Add product**
2. Configure:
   - **Product name**: `ChatKit Pro`
   - **Description**: `Includes 100 chat requests per month`
   - **Pricing model**: Standard (not usage-based)
   - **Amount**: `$40.00` per month
3. Click **Save product**

### 4. Add Stripe Secret Key to Replit

1. In your Replit project, click the **Secrets** tab (lock icon in sidebar)
2. Click **Add new secret**
3. Set:
   - **Key**: `STRIPE_SECRET_KEY`
   - **Value**: Your Stripe secret key (starts with `sk_test_` or `sk_live_`)
4. Click **Save**

The application will automatically detect the Stripe key and enable billing.

### 5. Set Up Customer Subscriptions

For each customer who subscribes:

**Option A: Using Stripe Dashboard**
1. Go to **Customers** > Select or create customer
2. Click **Add subscription**
3. Add both products:
   - Base subscription: `ChatKit Pro` ($40/month)
   - Metered usage: `ChatKit Extra Requests` ($0.50 per request)
4. Click **Start subscription**

**Option B: Using Stripe API**
```bash
# Create customer
curl https://api.stripe.com/v1/customers \\
  -u sk_test_YOUR_KEY: \\
  -d email="customer@example.com" \\
  -d name="Customer Name"

# Create subscription with both prices
curl https://api.stripe.com/v1/subscriptions \\
  -u sk_test_YOUR_KEY: \\
  -d customer="cus_ABC123" \\
  -d "items[0][price]"="price_BASE_SUBSCRIPTION" \\
  -d "items[1][price]"="price_METERED_USAGE"
```

### 6. Link Stripe Customers to App Users

You need to store the Stripe customer ID for each user in your database.

**Manual Method** (for testing):
1. Get the user's internal ID from your app (check the admin endpoint `/api/usage/USER_ID`)
2. Use the Replit Database viewer to update the user record
3. Add the `stripeCustomerId` field with the customer's Stripe ID (e.g., `cus_ABC123`)

**Automated Method** (recommended for production):
Create an API endpoint that links users to Stripe customers when they subscribe.

## Testing

### 1. Test Without Stripe (Development)
- The app will log warnings but continue working
- Extra requests won't be reported to Stripe
- Check console logs for: `[Stripe] Not configured - Add STRIPE_SECRET_KEY`

### 2. Test With Stripe Test Mode
1. Use a test mode secret key (`sk_test_...`)
2. Create a test customer with `stripeCustomerId` in database
3. Make 101+ requests to trigger extra usage billing
4. Check Stripe Dashboard > **Billing > Meters** to see reported usage
5. Preview the invoice: **Billing > Subscriptions** > Select customer > **Preview invoice**

### 3. Verify Usage Reporting
Check your server logs for:
```
[Stripe] Reported 1 extra requests for customer cus_ABC123 (user: user-123)
```

## Monitoring

### View User Usage
```bash
curl http://localhost:5000/api/usage/USER_ID
```

Returns:
```json
{
  "userId": "user-123",
  "month": "2025-11",
  "includedUsed": 100,
  "extraUsed": 15,
  "includedRemaining": 0,
  "totalRequests": 115
}
```

### Stripe Dashboard
- **Meters**: View real-time usage events
- **Subscriptions**: See upcoming invoices with usage charges
- **Invoices**: Finalized monthly bills

## Troubleshooting

### "User has no Stripe customer ID"
**Cause**: The user record in your database doesn't have a `stripeCustomerId`  
**Fix**: Add the Stripe customer ID to the user's database record

### "Not configured - Add STRIPE_SECRET_KEY"
**Cause**: Missing or invalid Stripe secret key  
**Fix**: Add `STRIPE_SECRET_KEY` to Replit Secrets

### "Invalid meter event name"
**Cause**: Meter event name in code doesn't match Stripe Dashboard  
**Fix**: Ensure the event name is exactly `extra_queries` in both places

### Stripe API Errors
Check the error message in server logs. Common issues:
- Invalid API key
- Customer doesn't exist
- Meter not found
- Rate limiting (1,000 events/sec max)

## Setting Up Webhooks (Recommended)

Webhooks allow you to monitor billing events and handle invoice generation automatically.

### 1. Create Webhook Endpoint in Stripe

1. Go to **Developers > Webhooks** in Stripe Dashboard
2. Click **Add endpoint**
3. Set **Endpoint URL**: `https://your-app.replit.app/api/webhooks/stripe`
4. Select events to listen to:
   - `invoice.payment_succeeded` - Invoice paid successfully
   - `invoice.payment_failed` - Payment failed
   - `invoice.finalized` - Invoice ready for payment
   - `customer.subscription.updated` - Subscription changed
   - `customer.subscription.deleted` - Subscription canceled
5. Click **Add endpoint**
6. Copy the **Signing secret** (starts with `whsec_`)

### 2. Add Webhook Secret to Replit

1. In Replit Secrets, add:
   - **Key**: `STRIPE_WEBHOOK_SECRET`
   - **Value**: Your webhook signing secret

### 3. Create Webhook Handler (Optional)

Create `app/api/webhooks/stripe/route.ts` to handle webhook events:

```typescript
import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

export async function POST(request: Request) {
  const body = await request.text();
  const signature = request.headers.get('stripe-signature')!;

  try {
    const event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );

    switch (event.type) {
      case 'invoice.payment_succeeded':
        console.log('Invoice paid:', event.data.object.id);
        // Send receipt email, update user status, etc.
        break;
      
      case 'invoice.payment_failed':
        console.log('Payment failed:', event.data.object.id);
        // Send failure notification, restrict access, etc.
        break;
      
      case 'invoice.finalized':
        console.log('Invoice finalized:', event.data.object.id);
        // Preview final charges before payment
        break;
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Webhook error:', error);
    return new Response(JSON.stringify({ error: 'Webhook failed' }), {
      status: 400,
    });
  }
}
```

### 4. Test Webhooks

Stripe provides a CLI for local testing:

```bash
# Install Stripe CLI
# https://stripe.com/docs/stripe-cli

# Forward webhooks to local development
stripe listen --forward-to http://localhost:5000/api/webhooks/stripe

# Trigger test events
stripe trigger invoice.payment_succeeded
```

## Production Checklist

- [ ] Switch to live mode Stripe key (`sk_live_...`)
- [ ] Create production meters and products
- [ ] **Set up webhook endpoint and verify it receives events**
- [ ] **Add webhook secret to Replit Secrets**
- [ ] Implement automated customer creation/linking
- [ ] Add usage alerts for high-volume users
- [ ] Consider implementing usage caps or rate limiting
- [ ] Test invoice generation end-to-end
- [ ] Set up billing notifications for customers
- [ ] **Test webhook handlers with Stripe CLI**

## Additional Resources

- [Stripe Billing Meters Documentation](https://docs.stripe.com/billing/subscriptions/usage-based)
- [Stripe API Reference](https://docs.stripe.com/api/billing/meter)
- [Usage-Based Pricing Guide](https://docs.stripe.com/billing/subscriptions/usage-based/implementation-guide)
