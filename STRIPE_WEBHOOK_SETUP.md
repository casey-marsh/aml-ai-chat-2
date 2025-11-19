# Stripe Webhook Setup Guide

This guide shows you how to configure Stripe webhooks so your app automatically captures customer subscriptions when they purchase through Wix.

## What This Does

When someone subscribes via your Wix Stripe checkout:
1. ✅ Stripe sends a webhook to your app
2. ✅ App automatically stores their customer ID + subscription ID
3. ✅ User is ready to use ChatKit with usage tracking enabled
4. ✅ Extra requests beyond 100/month are automatically billed

---

## Setup Steps

### 1. Get Your Webhook URL

Your webhook endpoint is:
```
https://YOUR-REPLIT-APP-URL.replit.app/api/webhooks/stripe
```

**To find your Replit URL:**
- Look at the preview window in Replit
- Copy the full URL (e.g., `https://5a5f0649...replit.dev`)
- Add `/api/webhooks/stripe` to the end

**Example:**
```
https://5a5f0649-192c-4e85-88bd-0edd7e2cc94a-00-2mlbc540madso.picard.replit.dev/api/webhooks/stripe
```

---

### 2. Add Webhook in Stripe Dashboard

1. **Go to Stripe Dashboard**
   - Navigate to: **Developers → Webhooks**
   - Make sure you're in **Test Mode** first

2. **Add Endpoint**
   - Click **+ Add endpoint**
   - Paste your webhook URL from Step 1

3. **Select Events to Listen For**
   Click **Select events** and choose these:
   - ✅ `customer.subscription.created` (when someone subscribes)
   - ✅ `customer.subscription.updated` (when subscription changes)
   - ✅ `customer.subscription.deleted` (when subscription cancels)

4. **Add the Endpoint**
   - Click **Add endpoint**
   - You'll see a new webhook listed

5. **Get the Signing Secret**
   - Click on your newly created webhook
   - Click **Reveal** under "Signing secret"
   - Copy the secret (starts with `whsec_...`)

---

### 3. Add Webhook Secret to Replit

1. **Open Replit Secrets**
   - Click the lock icon (🔒) in Replit sidebar
   - Click **+ New Secret**

2. **Add the Secret**
   - **Key**: `STRIPE_WEBHOOK_SECRET`
   - **Value**: Paste the signing secret from Step 2.5
   - Click **Add secret**

---

### 4. Test the Webhook

#### Option A: Use Stripe CLI (Recommended)
```bash
# Install Stripe CLI
# https://stripe.com/docs/stripe-cli

# Login
stripe login

# Forward webhooks to your local endpoint
stripe listen --forward-to http://localhost:5000/api/webhooks/stripe

# In another terminal, trigger a test event
stripe trigger customer.subscription.created
```

#### Option B: Use Stripe Dashboard
1. Go to **Developers → Webhooks**
2. Click on your webhook
3. Click **Send test webhook**
4. Select `customer.subscription.created`
5. Click **Send test webhook**

#### Option C: Create a Real Test Subscription
1. Use Stripe test mode
2. Create a test subscription with test card `4242 4242 4242 4242`
3. Check Replit logs for webhook activity

---

### 5. Verify It's Working

Check your Replit logs (workflow console) for messages like:
```
[stripe-webhook] Received event: customer.subscription.created
[stripe-webhook] Processing new subscription: sub_ABC123
[stripe-webhook] Customer: Test User (test@example.com)
[stripe-webhook] Stored user data for: test@example.com
```

Also check Stripe Dashboard → Webhooks → Your webhook → **Recent deliveries** to see successful 200 responses.

---

## Going Live (Production)

Once testing works, repeat for live mode:

1. **Switch Stripe to Live Mode**
   - Toggle in top-right of Stripe Dashboard

2. **Create Live Webhook**
   - Same URL as test mode
   - Same events selected
   - Get NEW signing secret (different from test)

3. **Update Replit Secret**
   - Replace `STRIPE_WEBHOOK_SECRET` with live secret
   - **Important**: Keep test secret saved somewhere for future testing

4. **Restart Workflow**
   - In Replit, restart your Next.js Dev Server
   - Verify webhook receives live events

---

## Troubleshooting

### Webhook Returns 400 Error
**Cause:** Signature verification failed  
**Fix:** 
- Make sure `STRIPE_WEBHOOK_SECRET` is added to Replit Secrets
- Verify the secret matches your Stripe webhook
- Restart the Replit workflow after adding secret

### No Events Received
**Fix:**
- Verify webhook URL is correct (no typos)
- Check webhook is activated in Stripe
- Make sure Replit workflow is running
- Check firewall/proxy settings

### "Stripe not configured" Error
**Fix:** Add `STRIPE_SECRET_KEY` to Replit Secrets

### Events Received But Not Stored
**Fix:**
- Check Replit console logs for errors
- Verify subscription has a customer email
- Check database permissions

---

## What Gets Stored

When a subscription is created, we store:
```json
{
  "email": "customer@example.com",
  "name": "Customer Name",
  "stripeCustomerId": "cus_ABC123",
  "stripeSubscriptionId": "sub_DEF456",
  "includedRemaining": 100,
  "monthStart": "2025-11",
  "includedUsedThisMonth": 0,
  "extraUsedThisMonth": 0,
  "subscriptionStatus": "active",
  "createdAt": "2025-11-14T10:30:00Z"
}
```

---

## Security Notes

- ✅ Webhook signature verification is enabled (prevents fake requests)
- ✅ Only processes subscription events (ignores others)
- ✅ Secret stored securely in environment variables
- ✅ Logs don't expose sensitive data

---

## Monitoring

**Check Recent Webhooks:**
- Stripe Dashboard → Developers → Webhooks → Your webhook → Recent deliveries
- Shows all events, responses, and any errors

**Check App Logs:**
- Replit workflow console shows detailed processing logs
- Look for `[stripe-webhook]` prefix

---

## FAQ

**Q: Do I need both Wix webhook and Stripe webhook?**  
A: No! Just use Stripe webhook. It's more reliable and gives you all the data you need.

**Q: What if customer cancels subscription?**  
A: Stripe sends `customer.subscription.deleted` event, app marks status as "canceled" in database.

**Q: Can I test without real payment?**  
A: Yes! Use Stripe test mode and test card `4242 4242 4242 4242`.

**Q: What about the $40 monthly fee - is that handled?**  
A: Yes! Customer pays both $40/month + usage through Stripe. Wix just hosts the signup/embed page.

---

## Next Steps

Once webhook is working:
1. ✅ Test a real subscription flow end-to-end
2. ✅ Verify usage tracking works (use `/test-billing` page)
3. ✅ Set up webhook for live mode when ready to launch
4. ✅ Monitor webhook deliveries regularly

Your billing automation is now complete! 🎉
