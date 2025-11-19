# Wix Automation Setup Guide

This guide shows you how to automatically create customers in your ChatKit billing system when they sign up on your Wix website.

## Overview

When someone signs up on your Wix site:
1. Wix sends their info to your Replit app
2. App creates Stripe customer + subscription automatically
3. Customer gets both: $40/month subscription + usage-based billing
4. Ready to use ChatKit immediately!

---

## Step-by-Step Setup

### 1. Get Your Webhook URL

Your webhook URL is:
```
https://YOUR-REPLIT-APP-URL.replit.app/api/webhooks/wix-signup
```

**Find your Replit URL:**
- Look at the top of your preview window in Replit
- It looks like: `https://5a5f0649-192c-4e85-88bd-0edd7e2cc94a-00-2mlbc540madso.picard.replit.dev`
- Add `/api/webhooks/wix-signup` to the end

**Example:**
```
https://5a5f0649-192c-4e85-88bd-0edd7e2cc94a-00-2mlbc540madso.picard.replit.dev/api/webhooks/wix-signup
```

---

### 2. Create Wix Automation

1. **Go to Wix Dashboard**
   - Log in to your Wix account
   - Open your site dashboard

2. **Navigate to Automations**
   - Click **Automations** in the left sidebar
   - Click **+ New Automation** or **Create Automation**

3. **Set Up Trigger**
   - Click **Add a trigger**
   - Search for "Members"
   - Select **Member created** or **Member registered**
   - This fires when someone signs up on your site

4. **Add Action: Send HTTP Request**
   - Click **Add an action**
   - Search for "HTTP" or "Webhook"
   - Select **Send HTTP request**

5. **Configure the HTTP Request**
   - **Method**: Select `POST`
   - **URL**: Paste your webhook URL from Step 1
   - **Headers**: Click **+ Add header**
     - Key: `Content-Type`
     - Value: `application/json`
   - **Body**: Click **Customize** and use this JSON structure:

   ```json
   {
     "email": "{{member.loginEmail}}",
     "firstName": "{{member.firstName}}",
     "lastName": "{{member.lastName}}",
     "memberId": "{{member.id}}"
   }
   ```

   **Note:** Use Wix's variable picker to insert the correct field references. The exact syntax may vary slightly in Wix's interface.

6. **Test the Automation**
   - Click **Test** in the automation builder
   - Create a test member signup
   - Check if the webhook receives data (see Testing section below)

7. **Activate**
   - Once testing works, click **Activate** or **Turn On**
   - Your automation is now live!

---

## What Happens Automatically

When a customer signs up:

1. **Wix sends webhook** with their email and name
2. **Your app creates:**
   - ✅ Stripe customer account
   - ✅ Subscription with $40/month + usage billing
   - ✅ Database record with 100 included requests
3. **Customer receives:**
   - Email from Stripe (optional, configure in Stripe settings)
   - Access to ChatKit
   - 100 free requests per month
   - Usage over 100 billed at NZ$0.50 each

---

## Testing

### Test from Wix
1. Create a test member account on your Wix site
2. Check your Replit logs for webhook activity
3. Verify customer appears in Stripe Dashboard

### Test Manually
Visit this URL in your browser to see webhook info:
```
https://YOUR-REPLIT-APP-URL.replit.app/api/webhooks/wix-signup
```

Or use the test page at `/test-billing` to manually create test customers.

### Check Logs
In Replit, look for logs like:
```
[wix-signup] Received webhook: {...}
[wix-signup] Processing signup for: John Doe (john@example.com)
[wix-signup] Created Stripe customer: cus_ABC123
[wix-signup] Created subscription: sub_DEF456
[wix-signup] Stored user data in database: john@example.com
```

---

## Troubleshooting

### "Stripe not configured" error
**Fix:** Make sure `STRIPE_SECRET_KEY` is added to Replit Secrets (🔒 icon in sidebar)

### Webhook not receiving data
**Fix:** 
- Check that URL is correct (should end with `/api/webhooks/wix-signup`)
- Verify automation is activated in Wix
- Check Wix automation logs for errors

### Customer created but subscription failed
**Fix:**
- Verify both Price IDs are correct in the webhook code
- Check Stripe Dashboard for error details
- Make sure prices are active (not archived)

### Email field is empty
**Fix:** Make sure you're mapping `{{member.loginEmail}}` correctly in the Wix automation body

---

## Alternative: Manual Customer Creation

If you prefer to manually add customers, use the test page:

1. Go to `/test-billing`
2. Enter customer details
3. Enter Stripe customer ID
4. Click "Link Customer"

---

## Subscription Details

**What customers get:**
- **Fixed:** NZ$40/month subscription fee
- **Variable:** NZ$0.50 per request over 100/month
- **Combined:** One invoice showing both charges

**Billing cycle:**
- Monthly (renews on same date each month)
- Usage resets to 100 included requests each month
- Extra usage added to next invoice

**Example invoice:**
```
Subscription Plan (1 month)         NZ$40.00
Extra Requests (23 requests)        NZ$11.50
────────────────────────────────────────────
Total                               NZ$51.50
```

---

## Production Checklist

Before going live:
- [ ] Test with a real Wix member signup
- [ ] Verify Stripe customer and subscription are created
- [ ] Check that usage tracking works (use test page)
- [ ] Confirm email notifications are sent (configure in Stripe)
- [ ] Switch Stripe from test mode to live mode
- [ ] Update webhook with live Stripe API key
- [ ] Test with a small beta group first

---

## Support

If you encounter issues:
1. Check Replit workflow logs for errors
2. Check Wix automation run history
3. Check Stripe Dashboard → Logs for API errors
4. Verify all environment variables are set

**Common fixes:**
- Restart Replit workflow after changing secrets
- Re-activate Wix automation after changes
- Verify JSON format in Wix automation body
