// Custom Express server with Supabase Auth + Next.js
import express from "express";
import next from "next";
import cookieParser from "cookie-parser";
import Stripe from "stripe";
import { isAuthenticated } from "./supabaseAuth";
import { isAdmin } from "./adminAuth";
import { generateCsrfToken, verifyCsrfToken } from "./csrf";
import { storage } from "./storage";
import {
  trackAuthenticatedRequest,
  getAuthenticatedUsage,
  FREE_TIER_LIMIT,
} from "../creditManager";

const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

const dev = process.env.NODE_ENV !== "production";
const hostname = "0.0.0.0";
const port = 5000;

// Initialize Next.js
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(async () => {
  const server = express();
  
  // Stripe webhook - MUST come before express.json() to get raw body
  server.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
    if (!stripe) {
      console.error("[stripe-webhook] Stripe not configured");
      return res.status(500).json({ error: "Stripe not configured" });
    }

    const signature = req.headers['stripe-signature'];
    if (!signature) {
      console.error("[stripe-webhook] No signature provided");
      return res.status(400).json({ error: "No signature provided" });
    }

    let event: Stripe.Event;

    try {
      const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
      
      if (webhookSecret) {
        event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
        console.log("[stripe-webhook] Signature verified");
      } else {
        console.warn("[stripe-webhook] WARNING: No webhook secret - skipping verification");
        event = JSON.parse(req.body.toString());
      }
    } catch (err: any) {
      console.error("[stripe-webhook] Signature verification failed:", err.message);
      return res.status(400).json({ error: `Webhook signature verification failed: ${err.message}` });
    }

    console.log(`[stripe-webhook] Received event: ${event.type}`);

    try {
      // Import db here to avoid circular dependency
      const { db } = await import("../db/index");
      const { users } = await import("../db/schema");
      const { eq } = await import("drizzle-orm");

      // Handle subscription created event
      if (event.type === "customer.subscription.created") {
        const subscription = event.data.object as Stripe.Subscription;
        console.log(`[stripe-webhook] Processing new subscription: ${subscription.id}`);

        const customerId = subscription.customer as string;
        const customer = await stripe.customers.retrieve(customerId);

        if (customer.deleted) {
          console.error("[stripe-webhook] Customer was deleted");
          return res.json({ received: true });
        }

        // Find user by Stripe customer ID
        let [user] = await db.select().from(users).where(eq(users.stripeCustomerId, customerId));

        // Fallback: Try to find by email if customer ID not found
        if (!user) {
          const email = customer.email;
          if (email) {
            [user] = await db.select().from(users).where(eq(users.email, email));
            
            if (user) {
              await db.update(users).set({ stripeCustomerId: customerId }).where(eq(users.id, user.id));
              console.log(`[stripe-webhook] Linked Stripe customer ${customerId} to user ${user.id} via email fallback`);
            }
          }
        }

        if (!user) {
          console.error(`[stripe-webhook] No user found with stripeCustomerId: ${customerId} or email: ${customer.email}`);
          return res.json({ received: true });
        }

        // Detect which plan was purchased by checking subscription items
        const { getPlanByPriceId, getIncludedTokens } = await import("../lib/stripe-config");
        let plan: "standard" | "premium" | null = null;
        const items = subscription.items.data;
        
        for (const item of items) {
          const priceId = item.price.id;
          const detectedPlan = getPlanByPriceId(priceId);
          if (detectedPlan) {
            plan = detectedPlan;
            break;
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
        await db.update(users).set({
          stripeSubscriptionId: subscription.id,
          subscriptionStatus: subscription.status,
          plan,
          includedRemaining: includedTokens,
          includedUsedThisMonth: 0,
          extraUsedThisMonth: 0,
          monthStart: new Date().toISOString().slice(0, 7),
          updatedAt: new Date(),
        }).where(eq(users.id, user.id));

        console.log(`[stripe-webhook] Activated subscription for user: ${user.id}`, {
          subscriptionId: subscription.id,
          status: subscription.status,
          customerId,
        });

        return res.json({ received: true });
      }

      // Handle subscription updated event
      if (event.type === "customer.subscription.updated") {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId = subscription.customer as string;
        
        const [user] = await db.select().from(users).where(eq(users.stripeCustomerId, customerId));

        if (!user) {
          console.error(`[stripe-webhook] No user found with stripeCustomerId: ${customerId}`);
          return res.json({ received: true });
        }

        // Detect plan changes (upgrades/downgrades)
        const { getPlanByPriceId, getIncludedTokens } = await import("../lib/stripe-config");
        let plan: "standard" | "premium" | null = null;
        const items = subscription.items.data;
        
        for (const item of items) {
          const priceId = item.price.id;
          const detectedPlan = getPlanByPriceId(priceId);
          if (detectedPlan) {
            plan = detectedPlan;
            break;
          }
        }

        // If plan changed, update credits accordingly
        if (plan && plan !== user.plan) {
          const includedTokens = getIncludedTokens(plan);
          console.log(`[stripe-webhook] Plan changed from ${user.plan} to ${plan}, updating credits to ${includedTokens} tokens`);
          
          await db.update(users).set({
            subscriptionStatus: subscription.status,
            plan,
            includedRemaining: includedTokens,
            includedUsedThisMonth: 0,
            extraUsedThisMonth: 0,
            monthStart: new Date().toISOString().slice(0, 7),
            updatedAt: new Date(),
          }).where(eq(users.id, user.id));
        } else {
          // Just update status if plan hasn't changed
          await db.update(users).set({
            subscriptionStatus: subscription.status,
            updatedAt: new Date(),
          }).where(eq(users.id, user.id));
        }

        console.log(`[stripe-webhook] Updated subscription status for user ${user.id} to ${subscription.status}`);
        return res.json({ received: true });
      }

      // Handle subscription deleted event
      if (event.type === "customer.subscription.deleted") {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId = subscription.customer as string;
        
        const [user] = await db.select().from(users).where(eq(users.stripeCustomerId, customerId));

        if (!user) {
          console.error(`[stripe-webhook] No user found with stripeCustomerId: ${customerId}`);
          return res.json({ received: true });
        }

        await db.update(users).set({
          subscriptionStatus: "canceled",
          updatedAt: new Date(),
        }).where(eq(users.id, user.id));

        console.log(`[stripe-webhook] Subscription canceled for user: ${user.id}`);
        return res.json({ received: true });
      }

      // Handle setup intent succeeded (payment method added)
      if (event.type === "setup_intent.succeeded") {
        const setupIntent = event.data.object as Stripe.SetupIntent;
        const customerId = setupIntent.customer as string;
        
        if (!customerId) {
          console.error("[stripe-webhook] No customer ID in setup intent");
          return res.json({ received: true });
        }

        const [user] = await db.select().from(users).where(eq(users.stripeCustomerId, customerId));

        if (!user) {
          console.error(`[stripe-webhook] No user found with stripeCustomerId: ${customerId}`);
          return res.json({ received: true });
        }

        await db.update(users).set({
          hasPaymentMethod: true,
          updatedAt: new Date(),
        }).where(eq(users.id, user.id));

        console.log(`[stripe-webhook] Payment method added for user: ${user.id}`);
        
        return res.json({ received: true });
      }

      console.log(`[stripe-webhook] Unhandled event type: ${event.type}`);
      return res.json({ received: true });

    } catch (error: any) {
      console.error("[stripe-webhook] Error processing webhook:", error);
      return res.status(500).json({ error: "Webhook processing failed" });
    }
  });
  
  // Parse JSON bodies and cookies for API routes
  server.use(express.json());
  server.use(cookieParser());
  
  // Auth endpoint - get current user
  server.get('/api/auth/user', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const user = await storage.getUser(userId);
      res.json({ user });
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  // Update profile endpoint with file upload
  const multer = (await import('multer')).default;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 5 * 1024 * 1024, // 5MB limit
    },
    fileFilter: (req, file, cb) => {
      if (file.mimetype.startsWith('image/')) {
        cb(null, true);
      } else {
        cb(new Error('Only image files are allowed'));
      }
    },
  });

  server.post('/api/update-profile', isAuthenticated, upload.single('profileImage'), async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const file = req.file;

      if (!file) {
        return res.status(400).json({ error: "No image file provided" });
      }

      const { db, getServiceRoleClient } = await import("../db/index");
      const { users } = await import("../db/schema");
      const { eq } = await import("drizzle-orm");

      // Get Supabase admin client for storage operations
      const supabaseAdmin = getServiceRoleClient();

      // Generate unique filename
      const fileExt = file.originalname.split('.').pop();
      const fileName = `${userId}-${Date.now()}.${fileExt}`;
      const filePath = `avatars/${fileName}`;

      // Upload to Supabase Storage
      const { data: uploadData, error: uploadError } = await supabaseAdmin.storage
        .from('avatars')
        .upload(filePath, file.buffer, {
          contentType: file.mimetype,
          upsert: true
        });

      if (uploadError) {
        console.error("Error uploading to Supabase Storage:", uploadError);
        return res.status(500).json({ error: "Failed to upload image" });
      }

      // Get public URL
      const { data: { publicUrl } } = supabaseAdmin.storage
        .from('avatars')
        .getPublicUrl(filePath);

      // Update profile image URL in database
      await db
        .update(users)
        .set({ 
          profileImageUrl: publicUrl,
          updatedAt: new Date()
        })
        .where(eq(users.id, userId));

      res.json({ success: true, message: "Profile updated successfully", profileImageUrl: publicUrl });
    } catch (error) {
      console.error("Error updating profile:", error);
      res.status(500).json({ error: "Failed to update profile" });
    }
  });

  // Accept terms and conditions
  server.post('/api/accept-terms', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { db } = await import("../db/index");
      const { users } = await import("../db/schema");
      const { eq, and } = await import("drizzle-orm");
      
      // Atomic update: only set termsAccepted if it wasn't already true
      // This prevents race conditions from duplicate credit grants
      const [updatedUser] = await db
        .update(users)
        .set({
          termsAccepted: true,
          termsAcceptedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(users.id, userId),
            eq(users.termsAccepted, false)
          )
        )
        .returning();
      
      // If no rows were updated, user already accepted terms
      if (!updatedUser) {
        console.log(`[accept-terms] User ${userId} already accepted terms`);
        return res.json({ success: true, alreadyAccepted: true });
      }
      
      console.log(`[accept-terms] User ${userId} accepted terms at ${updatedUser.termsAcceptedAt}`);
      
      // Grant 3 free tier credits only to new free-tier users (not subscribers)
      const hasActiveSubscription = updatedUser.subscriptionStatus === 'active' || 
                                    updatedUser.subscriptionStatus === 'trialing';
      
      if (!hasActiveSubscription) {
        const { grantFreeTierCredits } = await import("../creditManager");
        await grantFreeTierCredits(userId);
        console.log(`[accept-terms] Granted free tier credits to new user ${userId}`);
      } else {
        console.log(`[accept-terms] Skipped credit grant for subscriber ${userId}`);
      }
      
      res.json({ success: true });
    } catch (error) {
      console.error("Error accepting terms:", error);
      res.status(500).json({ error: "Failed to accept terms" });
    }
  });

  // Get threads for current user
  server.get('/api/threads', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { db } = await import("../db/index");
      const { threads } = await import("../db/schema");
      const { eq, desc } = await import("drizzle-orm");

      const userThreads = await db
        .select()
        .from(threads)
        .where(eq(threads.userId, userId))
        .orderBy(desc(threads.lastMessageAt));

      const formattedThreads = userThreads.map(thread => ({
        id: thread.id,
        createdAt: Math.floor(new Date(thread.createdAt).getTime() / 1000),
        lastMessageAt: Math.floor(new Date(thread.lastMessageAt).getTime() / 1000),
        preview: thread.preview || "New conversation",
      }));

      return res.json({ threads: formattedThreads });
    } catch (error: any) {
      console.error("[threads] Error fetching threads:", error);
      return res.status(500).json({ error: "Failed to fetch threads" });
    }
  });

  // Get messages for a specific thread
  server.get('/api/threads/:threadId/messages', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { threadId } = req.params;
      const { db } = await import("../db/index");
      const { threads, messages } = await import("../db/schema");
      const { eq, and } = await import("drizzle-orm");

      // Verify thread belongs to user
      const [thread] = await db
        .select()
        .from(threads)
        .where(and(eq(threads.id, threadId), eq(threads.userId, userId)))
        .limit(1);

      if (!thread) {
        return res.status(404).json({ error: "Thread not found" });
      }

      // Fetch messages
      const threadMessages = await db
        .select()
        .from(messages)
        .where(eq(messages.threadId, threadId))
        .orderBy(messages.createdAt);

      const formattedMessages = threadMessages.map(msg => ({
        id: msg.id,
        role: msg.role,
        content: msg.content,
        citations: msg.citations || undefined,
        timestamp: Math.floor(new Date(msg.createdAt).getTime()),
      }));

      return res.json({ messages: formattedMessages });
    } catch (error: any) {
      console.error("[threads] Error fetching messages:", error);
      return res.status(500).json({ error: "Failed to fetch messages" });
    }
  });

  // Save or update a thread
  server.post('/api/threads', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { threadId, preview } = req.body;

      if (!threadId) {
        return res.status(400).json({ error: "Thread ID required" });
      }

      const { db } = await import("../db/index");
      const { threads } = await import("../db/schema");
      const { sql } = await import("drizzle-orm");

      const previewText = preview || "New conversation";

      await db.execute(sql`
        INSERT INTO threads (id, user_id, created_at, last_message_at, preview)
        VALUES (${threadId}, ${userId}, NOW(), NOW(), ${previewText})
        ON CONFLICT (id)
        DO UPDATE SET
          last_message_at = NOW(),
          preview = COALESCE(${previewText}, threads.preview)
      `);

      return res.json({ success: true });
    } catch (error: any) {
      console.error("[threads] Error saving thread:", error);
      return res.status(500).json({ error: "Failed to save thread" });
    }
  });

  // Cleanup endpoint for deleting vector stores when chat ends
  server.post('/api/cleanup-vector-store', isAuthenticated, async (req: any, res) => {
    try {
      const { OpenAI } = await import("openai");
      const { db } = await import("../db/index");
      const { threads } = await import("../db/schema");
      const { eq } = await import("drizzle-orm");
      
      const userId = req.user.claims.sub;
      const { threadId } = req.body;
      
      if (!threadId) {
        return res.status(400).json({ error: 'Thread ID required' });
      }
      
      const [thread] = await db.select().from(threads).where(eq(threads.id, threadId));
      
      if (!thread || thread.userId !== userId) {
        return res.status(404).json({ error: 'Thread not found' });
      }
      
      if (thread.vectorStoreId) {
        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
        try {
          await (openai as any).vectorStores.del(thread.vectorStoreId);
          console.log(`[cleanup] Deleted vector store: ${thread.vectorStoreId}`);
          
          await db.update(threads).set({ vectorStoreId: null }).where(eq(threads.id, threadId));
        } catch (error: any) {
          console.error('[cleanup] Error deleting vector store:', error);
          return res.status(500).json({ 
            error: 'Failed to delete vector store', 
            details: error.message 
          });
        }
      }
      
      res.json({ success: true });
    } catch (error: any) {
      console.error('[cleanup] Server error:', error);
      res.status(500).json({ error: 'Internal server error', details: error.message });
    }
  });

  // File upload endpoint for document uploads - Creates temporary vector store for conversation
  server.post('/api/upload-files', isAuthenticated, async (req: any, res) => {
    console.log('[upload-files] Request received');
    try {
      const multer = (await import("multer")).default;
      const { OpenAI, toFile } = await import("openai");
      
      const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
      const upload = multer({ storage: multer.memoryStorage() });
      
      upload.array('files')(req, res, async (err) => {
        if (err) {
          console.error('[upload-files] Multer error:', err);
          return res.status(400).json({ error: 'File upload failed', details: err.message });
        }
        
        const files = req.files as Express.Multer.File[];
        if (!files || files.length === 0) {
          return res.status(400).json({ error: 'No files uploaded' });
        }
        
        try {
          console.log(`[upload-files] Processing ${files.length} file(s)`);
          
          // Create empty vector store first
          const vectorStore = await (openai as any).vectorStores.create({
            name: `user-docs-${Date.now()}`
          });
          console.log(`[upload-files] Created vector store: ${vectorStore.id}`);
          
          // Convert multer buffers to OpenAI-compatible file objects using toFile()
          const fileObjects = await Promise.all(
            files.map(file => toFile(file.buffer, file.originalname))
          );
          
          console.log(`[upload-files] Uploading and indexing ${files.length} file(s)...`);
          
          // Use uploadAndPoll to attach files and wait for indexing to complete
          const fileBatch = await (openai as any).vectorStores.fileBatches.uploadAndPoll(
            vectorStore.id,
            { files: fileObjects }
          );
          
          console.log(`[upload-files] File batch completed:`, {
            status: fileBatch.status,
            completed: fileBatch.file_counts.completed,
            failed: fileBatch.file_counts.failed,
            total: fileBatch.file_counts.total
          });
          
          if (fileBatch.file_counts.completed === 0) {
            console.error(`[upload-files] No files were successfully indexed`);
            return res.status(500).json({ 
              error: 'Failed to process files. Please try again with different files.' 
            });
          }
          
          console.log(`[upload-files] Successfully indexed ${fileBatch.file_counts.completed} file(s)`);
          
          res.json({ 
            vectorStoreId: vectorStore.id,
            fileCount: fileBatch.file_counts.completed
          });
        } catch (error: any) {
          console.error('[upload-files] OpenAI error:', error);
          res.status(500).json({ error: 'Failed to upload files to AI', details: error.message });
        }
      });
    } catch (error) {
      console.error('[upload-files] Server error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Chat endpoint with streaming - Handles messages, calls OpenAI Agents SDK, and streams responses
  server.post('/api/chat', isAuthenticated, async (req: any, res) => {
    try {
      const { runWorkflowStream } = await import("../lib/agent-workflow");
      const { db } = await import("../db/index");
      const { threads, messages, sources } = await import("../db/schema");
      const { eq, desc, sql } = await import("drizzle-orm");
      
      const openaiApiKey = process.env.OPENAI_API_KEY;
      if (!openaiApiKey) {
        return res.status(500).json({ error: "Missing OPENAI_API_KEY" });
      }

      const userId = req.user.claims.sub;
      const { message, threadId, vectorStoreId } = req.body;

      if (!message || typeof message !== 'string') {
        return res.status(400).json({ error: "Message is required" });
      }

      // Check if user has accepted terms
      const user = await storage.getUser(userId);
      if (!user || !user.termsAccepted) {
        return res.status(403).json({
          error: "Terms not accepted",
          requiresTerms: true,
        });
      }

      // Check credit availability before processing
      const usage: any = await getAuthenticatedUsage(userId);
      const hasActiveSubscription = usage.subscriptionStatus === "active";
      const hasIncludedCredits = usage.includedRemaining > 0;

      // Free tier users must have credits
      if (!hasActiveSubscription && !hasIncludedCredits) {
        return res.status(402).json({
          error: "No credits available",
          limitReached: true,
          requiresSubscription: true,
          includedRemaining: 0,
        });
      }

      // Generate or use existing thread ID
      const currentThreadId = threadId || `thread_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      // Retrieve conversation history and convert to AgentInputItem format
      let previousHistory: any[] = [];
      if (threadId) {
        const previousMessages = await db
          .select()
          .from(messages)
          .where(eq(messages.threadId, threadId))
          .orderBy(messages.createdAt);

        previousHistory = previousMessages.map(msg => ({
          role: msg.role as "user" | "assistant",
          content: [{ type: msg.role === "user" ? "input_text" : "output_text", text: msg.content }],
        }));
      }

      // Set up Server-Sent Events headers
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();
      
      // Send initial event with thread ID
      res.write(`data: ${JSON.stringify({ type: 'threadId', threadId: currentThreadId })}\n\n`);

      let fullResponse = '';
      let citations: any[] = [];
      let inputTokens = 0;
      let outputTokens = 0;
      let totalTokens = 0;

      // Retrieve thread's vector store ID if this is an existing thread
      let threadVectorStoreId = vectorStoreId;
      if (threadId && !vectorStoreId) {
        const [existingThread] = await db.select().from(threads).where(eq(threads.id, threadId));
        if (existingThread?.vectorStoreId) {
          threadVectorStoreId = existingThread.vectorStoreId;
        }
      }

      console.log('[chat] Vector store ID for this message:', {
        receivedVectorStoreId: vectorStoreId,
        threadVectorStoreId,
        threadId,
        hasVectorStore: !!threadVectorStoreId
      });

      // Fetch official source documents for citation formatting
      let officialSources: Array<{ name: string; url: string }> = [];
      try {
        const sourcesResult = await db
          .select({ name: sources.name, url: sources.url })
          .from(sources)
          .where(eq(sources.isActive, true))
          .orderBy(sources.displayOrder);
        
        officialSources = sourcesResult;
        
        if (dev) {
          console.log('[chat] Loaded official sources for citations:', officialSources.length);
        }
      } catch (sourceError) {
        console.error('[chat] Error fetching sources:', sourceError);
        // Continue with empty array - agents will handle gracefully
      }

      // Stream the agent response
      for await (const chunk of runWorkflowStream(message, previousHistory, threadVectorStoreId, officialSources)) {
        if (chunk.type === 'text' && chunk.content) {
          fullResponse += chunk.content;
          res.write(`data: ${JSON.stringify({ type: 'text', content: chunk.content })}\n\n`);
          // Force immediate flush to ensure streaming (not buffering)
          if ((res as any).flush) {
            (res as any).flush();
          }
        } else if (chunk.type === 'done') {
          citations = chunk.citations || [];
          inputTokens = chunk.inputTokens || 0;
          outputTokens = chunk.outputTokens || 0;
          totalTokens = chunk.totalTokens || 0;
        } else if (chunk.type === 'error') {
          res.write(`data: ${JSON.stringify({ type: 'error', content: chunk.content })}\n\n`);
          res.end();
          return;
        }
      }

      if (dev) {
        console.log("[chat] Agent workflow streaming completed", {
          inputTokens,
          outputTokens,
          totalTokens,
          messageLength: fullResponse.length,
          citationsCount: citations.length,
        });
      }

      // Track token usage (both input and output)
      const creditCheck = await trackAuthenticatedRequest(userId, totalTokens);

      // Create thread if it doesn't exist
      const previewText = message.substring(0, 100);
      const vectorStoreIdValue = vectorStoreId || null;
      await db.execute(sql`
        INSERT INTO threads (id, user_id, created_at, last_message_at, preview, vector_store_id)
        VALUES (${currentThreadId}, ${userId}, NOW(), NOW(), ${previewText}, ${vectorStoreIdValue})
        ON CONFLICT (id)
        DO UPDATE SET 
          last_message_at = NOW(),
          vector_store_id = COALESCE(${vectorStoreIdValue}, threads.vector_store_id)
      `);

      // Save both messages to database
      const userMessageId = `msg_${Date.now()}_user_${Math.random().toString(36).substr(2, 9)}`;
      const assistantMessageId = `msg_${Date.now()}_asst_${Math.random().toString(36).substr(2, 9)}`;

      await db.insert(messages).values([
        {
          id: userMessageId,
          threadId: currentThreadId,
          userId,
          role: "user",
          content: message,
          tokenCount: inputTokens,
        },
        {
          id: assistantMessageId,
          threadId: currentThreadId,
          userId,
          role: "assistant",
          content: fullResponse,
          citations: citations.length > 0 ? citations : null,
          tokenCount: outputTokens,
        },
      ]);

      // Get updated usage stats after token tracking
      const finalUsage: any = await getAuthenticatedUsage(userId);

      // Send final completion event with metadata
      const completionData: any = {
        type: 'done',
        citations: citations || [],
        threadId: currentThreadId,
        limitReached: false,
        usageType: creditCheck.type,
        includedRemaining: finalUsage.includedRemaining || 0,
        includedUsed: finalUsage.includedUsed || 0,
        extraUsed: finalUsage.extraUsed || 0,
      };

      // Check if free user hit limit after this message
      if (!creditCheck.ok && (creditCheck as any).requiresSubscription) {
        completionData.limitReached = true;
        completionData.requiresSubscription = true;
        completionData.usageType = "free";
        completionData.includedRemaining = 0;
      }

      res.write(`data: ${JSON.stringify(completionData)}\n\n`);
      res.end();
    } catch (error: any) {
      console.error("[chat] Error:", error);
      return res.status(500).json({ error: "Failed to process message" });
    }
  });

  // Track token usage - Consume tokens based on output_tokens from OpenAI completion (onResponseEnd)
  server.post('/api/track-message', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { tokenCount = 0 } = req.body;
      
      // Consume tokens for this response
      const creditCheck = await trackAuthenticatedRequest(userId, tokenCount);
      
      if (dev) {
        console.log("[track-message] Tokens consumed", {
          userId,
          tokenCount,
          type: creditCheck.type,
          ok: creditCheck.ok,
          remaining: creditCheck.includedRemaining,
          used: creditCheck.includedUsed,
        });
      }

      // If user hit limit and is on free tier, return limitReached
      if (!creditCheck.ok && (creditCheck as any).requiresSubscription) {
        return res.json({
          limitReached: true,
          requiresSubscription: true,
          usageType: "free",
          includedRemaining: 0,
          includedUsed: creditCheck.includedUsed,
          extraUsed: creditCheck.extraUsed || 0,
        });
      }

      // Success - tokens consumed
      return res.json({
        limitReached: false,
        usageType: creditCheck.type,
        includedRemaining: creditCheck.includedRemaining,
        includedUsed: creditCheck.includedUsed,
        extraUsed: creditCheck.extraUsed || 0,
      });
    } catch (error) {
      console.error("Track message error", error);
      return res.status(500).json({ error: "Unexpected error" });
    }
  });

  // Setup payment method (no charge) for free tier access
  server.post('/api/setup-payment', isAuthenticated, async (req: any, res) => {
    if (!stripe) {
      return res.status(500).json({ error: "Stripe not configured" });
    }

    try {
      const userId = req.user.claims.sub;
      const user = await storage.getUser(userId);

      if (!user || !user.email) {
        return res.status(400).json({ error: "User email not found" });
      }

      let stripeCustomerId = user.stripeCustomerId;

      if (!stripeCustomerId) {
        const existingCustomers = await stripe.customers.list({
          email: user.email,
          limit: 1,
        });

        if (existingCustomers.data.length > 0) {
          stripeCustomerId = existingCustomers.data[0].id;
        } else {
          const customer = await stripe.customers.create({
            email: user.email,
            name: user.displayName || undefined,
          });
          stripeCustomerId = customer.id;
        }
        
        await storage.updateUserStripeCustomer(userId, stripeCustomerId);
        console.log(`[setup-payment] Linked Stripe customer ${stripeCustomerId} to user ${userId}`);
      }

      const origin = req.headers.origin || req.headers.referer?.split('?')[0].replace(/\/$/, '') || process.env.NEXT_PUBLIC_BASE_URL;
      const baseUrl = origin || `http://localhost:${port}`;
      
      const session = await stripe.checkout.sessions.create({
        customer: stripeCustomerId,
        mode: "setup",
        currency: "nzd",
        success_url: `${baseUrl}/?payment_setup=success`,
        cancel_url: `${baseUrl}/?payment_setup=canceled`,
      });

      console.log(`[setup-payment] Created setup session for ${user.email}: ${session.url}`);
      return res.json({ url: session.url });
    } catch (error: any) {
      console.error("[setup-payment] Error:", error);
      return res.status(500).json({ error: error.message });
    }
  });

  // Verify payment method (fallback when webhook doesn't fire)
  server.post('/api/verify-payment-method', isAuthenticated, async (req: any, res) => {
    if (!stripe) {
      return res.status(500).json({ error: "Stripe not configured" });
    }

    try {
      const userId = req.user.claims.sub;
      const user = await storage.getUser(userId);

      if (!user || !user.stripeCustomerId) {
        return res.json({ hasPaymentMethod: false });
      }

      // Check Stripe for payment methods
      const paymentMethods = await stripe.paymentMethods.list({
        customer: user.stripeCustomerId,
        type: 'card',
        limit: 1,
      });

      const hasPaymentMethod = paymentMethods.data.length > 0;

      // Update database if payment method exists but not marked in DB
      if (hasPaymentMethod && !user.hasPaymentMethod) {
        const { db } = await import("../db/index");
        const { users } = await import("../db/schema");
        const { eq } = await import("drizzle-orm");
        
        await db.update(users).set({
          hasPaymentMethod: true,
          updatedAt: new Date(),
        }).where(eq(users.id, userId));
        console.log(`[verify-payment] Updated hasPaymentMethod for user ${userId}`);
      }

      return res.json({ hasPaymentMethod });
    } catch (error: any) {
      console.error("[verify-payment] Error:", error);
      return res.status(500).json({ error: error.message });
    }
  });

  // Verify subscription (fallback when webhook doesn't fire)
  server.post('/api/verify-subscription', isAuthenticated, async (req: any, res) => {
    if (!stripe) {
      return res.status(500).json({ error: "Stripe not configured" });
    }

    try {
      const userId = req.user.claims.sub;
      const user = await storage.getUser(userId);

      if (!user || !user.stripeCustomerId) {
        return res.json({ hasSubscription: false });
      }

      // Fetch subscriptions from Stripe
      const subscriptions = await stripe.subscriptions.list({
        customer: user.stripeCustomerId,
        status: 'active',
        limit: 1,
      });

      if (subscriptions.data.length === 0) {
        return res.json({ hasSubscription: false });
      }

      const subscription = subscriptions.data[0];
      const { STRIPE_PRICE_IDS } = await import("../lib/stripe-config");
      
      // Detect plan from subscription items
      let plan: "standard" | "premium" = "standard";
      let includedTokens = 50000;
      let meteredItemId: string | null = null;

      for (const item of subscription.items.data) {
        if (item.price.id === STRIPE_PRICE_IDS.standard.monthly) {
          plan = "standard";
          includedTokens = 50000;
        } else if (item.price.id === STRIPE_PRICE_IDS.premium.monthly) {
          plan = "premium";
          includedTokens = 120000;
        } else if (item.price.id === STRIPE_PRICE_IDS.metered.priceId) {
          meteredItemId = item.id;
        }
      }

      console.log(`[verify-subscription] Found active subscription for user ${userId}: plan=${plan}, tokens=${includedTokens}`);

      // Update database with subscription details
      const { db } = await import("../db/index");
      const { users } = await import("../db/schema");
      const { eq } = await import("drizzle-orm");
      
      await db.update(users).set({
        plan,
        subscriptionStatus: subscription.status,
        stripeSubscriptionId: subscription.id,
        stripeMeteredSubscriptionItemId: meteredItemId,
        includedRemaining: includedTokens,
        includedUsedThisMonth: 0,
        extraUsedThisMonth: 0,
        monthStart: getMonthStamp(),
        hasPaymentMethod: true,
        updatedAt: new Date(),
      }).where(eq(users.id, userId));

      console.log(`[verify-subscription] Updated user ${userId} with ${plan} plan and ${includedTokens} tokens`);

      return res.json({
        hasSubscription: true,
        plan,
        includedTokens,
      });
    } catch (error: any) {
      console.error("[verify-subscription] Error:", error);
      return res.status(500).json({ error: error.message });
    }
  });

  // Helper function to get current month stamp
  function getMonthStamp() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }

  // Create Stripe checkout session (authenticated users only)
  server.post('/api/create-stripe-checkout', isAuthenticated, async (req: any, res) => {
    if (!stripe) {
      return res.status(500).json({ error: "Stripe not configured" });
    }

    try {
      const { plan = "standard" } = req.body;
      const { STRIPE_PRICE_IDS } = await import("../lib/stripe-config");
      
      if (plan !== "standard" && plan !== "premium") {
        return res.status(400).json({ error: "Invalid plan selection" });
      }

      const userId = req.user.claims.sub;
      const user = await storage.getUser(userId);

      if (!user || !user.email) {
        return res.status(400).json({ error: "User email not found" });
      }

      let stripeCustomerId = user.stripeCustomerId;

      if (!stripeCustomerId) {
        const existingCustomers = await stripe.customers.list({
          email: user.email,
          limit: 1,
        });

        if (existingCustomers.data.length > 0) {
          stripeCustomerId = existingCustomers.data[0].id;
        } else {
          const customer = await stripe.customers.create({
            email: user.email,
            name: user.displayName || undefined,
          });
          stripeCustomerId = customer.id;
        }
        
        // Persist stripeCustomerId BEFORE creating checkout session
        await storage.updateUserStripeCustomer(userId, stripeCustomerId);
        console.log(`[checkout] Linked Stripe customer ${stripeCustomerId} to user ${userId}`);
        
        // Small delay to ensure database commit completes
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      const origin = req.headers.origin || req.headers.referer?.split('?')[0].replace(/\/$/, '') || process.env.NEXT_PUBLIC_BASE_URL;
      const baseUrl = origin || `http://localhost:${port}`;
      
      const monthlyPriceId = STRIPE_PRICE_IDS[plan as "standard" | "premium"].monthly;
      const meteredPriceId = STRIPE_PRICE_IDS.metered.priceId;
      
      const session = await stripe.checkout.sessions.create({
        customer: stripeCustomerId,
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
        success_url: `${baseUrl}/?subscribed=true`,
        cancel_url: `${baseUrl}/subscribe?plan=${plan}&canceled=true`,
      });

      console.log(`[checkout] Created session for ${user.email}: ${session.url}`);
      return res.json({ url: session.url });
    } catch (error: any) {
      console.error("[checkout] Error:", error);
      return res.status(500).json({ error: error.message });
    }
  });

  // Cancel subscription
  server.post('/api/cancel-subscription', isAuthenticated, async (req: any, res) => {
    if (!stripe) {
      return res.status(500).json({ error: "Stripe not configured" });
    }

    try {
      const userId = req.user.claims.sub;
      const user = await storage.getUser(userId);

      if (!user || !user.stripeSubscriptionId) {
        return res.status(400).json({ error: "No active subscription found." });
      }

      const subscription = await stripe.subscriptions.cancel(user.stripeSubscriptionId);

      console.log(`[cancel-subscription] Stripe cancellation response:`, {
        id: subscription.id,
        status: subscription.status,
        cancel_at_period_end: subscription.cancel_at_period_end,
      });

      if (subscription.status === 'canceled') {
        const { db } = await import("../db/index");
        const { users } = await import("../db/schema");
        const { eq } = await import("drizzle-orm");

        await db.update(users).set({
          subscriptionStatus: 'canceled',
          plan: null,
          includedRemaining: 0,
          stripeSubscriptionId: null,
        }).where(eq(users.id, userId));

        console.log(`[cancel-subscription] Updated user ${user.email} subscription status to canceled`);
      } else {
        console.warn(`[cancel-subscription] Subscription ${subscription.id} status is ${subscription.status}, not canceled`);
      }

      return res.json({ 
        success: true, 
        message: "Subscription canceled successfully",
        status: subscription.status 
      });
    } catch (error: any) {
      console.error("[cancel-subscription] Error:", error);
      
      if (error.code === 'resource_missing') {
        return res.status(400).json({ 
          error: "Subscription not found. It may have already been canceled." 
        });
      }
      
      return res.status(500).json({ 
        error: "Unable to cancel subscription. Please try again later or contact support." 
      });
    }
  });

  // Create Stripe Customer Portal session for billing management
  server.post('/api/create-portal-session', isAuthenticated, async (req: any, res) => {
    if (!stripe) {
      return res.status(500).json({ error: "Stripe not configured" });
    }

    try {
      const userId = req.user.claims.sub;
      const user = await storage.getUser(userId);

      if (!user || !user.stripeCustomerId) {
        return res.status(400).json({ error: "No subscription found. Please subscribe to a plan first." });
      }

      const origin = req.headers.origin || req.headers.referer?.split('?')[0].replace(/\/$/, '') || process.env.NEXT_PUBLIC_BASE_URL;
      const baseUrl = origin || `http://localhost:${port}`;

      const portalSession = await stripe.billingPortal.sessions.create({
        customer: user.stripeCustomerId,
        return_url: `${baseUrl}/`,
      });

      console.log(`[portal] Created billing portal session for ${user.email}`);
      return res.json({ url: portalSession.url });
    } catch (error: any) {
      console.error("[portal] Error:", error);
      
      // Provide user-friendly error messages
      if (error.code === 'resource_missing') {
        return res.status(400).json({ 
          error: "Your subscription information is outdated. Please contact support or subscribe to a plan." 
        });
      }
      
      return res.status(500).json({ 
        error: "Unable to access billing portal. Please try again later." 
      });
    }
  });

  // ============ ADMIN ENDPOINTS ============
  
  // Get all users (admin only) and generate CSRF token
  server.get('/api/admin/users', isAdmin, async (req: any, res) => {
    try {
      const { db } = await import("../db/index");
      const { users } = await import("../db/schema");
      const { desc } = await import("drizzle-orm");

      const allUsers = await db
        .select()
        .from(users)
        .orderBy(desc(users.createdAt));

      const csrfToken = generateCsrfToken(res);
      res.json({ users: allUsers, csrfToken });
    } catch (error) {
      console.error("[admin] Error fetching users:", error);
      res.status(500).json({ error: "Failed to fetch users" });
    }
  });

  // Add tokens to a user (admin only + CSRF protected)
  server.post('/api/admin/add-tokens', isAdmin, verifyCsrfToken, async (req: any, res) => {
    try {
      const { userId, tokens } = req.body;

      if (!userId || typeof tokens !== 'number') {
        return res.status(400).json({ error: "userId and tokens (number) are required" });
      }

      const { db } = await import("../db/index");
      const { users } = await import("../db/schema");
      const { eq, sql } = await import("drizzle-orm");

      // Add tokens to includedRemaining
      await db
        .update(users)
        .set({
          includedRemaining: sql`${users.includedRemaining} + ${tokens}`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));

      const [updatedUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, userId));

      console.log(`[admin] Added ${tokens} tokens to user ${updatedUser.email}`);
      res.json({ success: true, user: updatedUser });
    } catch (error) {
      console.error("[admin] Error adding tokens:", error);
      res.status(500).json({ error: "Failed to add tokens" });
    }
  });

  // Reset monthly usage for a user (admin only + CSRF protected)
  server.post('/api/admin/reset-month', isAdmin, verifyCsrfToken, async (req: any, res) => {
    try {
      const { userId } = req.body;

      if (!userId) {
        return res.status(400).json({ error: "userId is required" });
      }

      const { db } = await import("../db/index");
      const { users } = await import("../db/schema");
      const { eq } = await import("drizzle-orm");

      const monthStart = new Date().toISOString().slice(0, 7); // YYYY-MM

      await db
        .update(users)
        .set({
          includedUsedThisMonth: 0,
          extraUsedThisMonth: 0,
          monthStart,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));

      const [updatedUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, userId));

      console.log(`[admin] Reset monthly usage for user ${updatedUser.email}`);
      res.json({ success: true, user: updatedUser });
    } catch (error) {
      console.error("[admin] Error resetting month:", error);
      res.status(500).json({ error: "Failed to reset month" });
    }
  });

  // Get all files from the default vector store (admin only)
  server.get('/api/admin/vector-store-files', isAdmin, async (req: any, res) => {
    try {
      const OpenAI = (await import("openai")).default;
      const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
      
      const vectorStoreId = 'vs_691297651a848191a8bccb18ab6e37f7';
      
      const files = await (openai as any).vectorStores.files.list(vectorStoreId);

      const filesWithNames = [];
      for await (const file of files) {
        try {
          const fileInfo = await openai.files.retrieve(file.id);
          filesWithNames.push({
            id: file.id,
            filename: fileInfo.filename,
            vectorStoreId: file.vector_store_id,
            status: file.status,
            createdAt: file.created_at,
          });
        } catch (error) {
          console.error(`[admin] Error fetching file ${file.id}:`, error);
          filesWithNames.push({
            id: file.id,
            filename: 'Unknown',
            vectorStoreId: file.vector_store_id,
            status: file.status,
            createdAt: file.created_at,
          });
        }
      }

      console.log(`[admin] Fetched ${filesWithNames.length} files from vector store`);
      res.json({ files: filesWithNames });
    } catch (error) {
      console.error("[admin] Error fetching vector store files:", error);
      res.status(500).json({ error: "Failed to fetch vector store files" });
    }
  });

  // Get all sources (admin only)
  server.get('/api/admin/sources', isAdmin, async (req: any, res) => {
    try {
      const { db } = await import("../db/index");
      const { sources } = await import("../db/schema");
      const { asc } = await import("drizzle-orm");

      const allSources = await db
        .select()
        .from(sources)
        .orderBy(asc(sources.displayOrder));

      const csrfToken = generateCsrfToken(res);
      res.json({ sources: allSources, csrfToken });
    } catch (error) {
      console.error("[admin] Error fetching sources:", error);
      res.status(500).json({ error: "Failed to fetch sources" });
    }
  });

  // Create a new source (admin only + CSRF protected)
  server.post('/api/admin/sources', isAdmin, verifyCsrfToken, async (req: any, res) => {
    try {
      const { name, url, displayOrder, isActive, vectorStoreFileId } = req.body;

      if (!name || !url) {
        return res.status(400).json({ error: "name and url are required" });
      }

      const { db } = await import("../db/index");
      const { sources } = await import("../db/schema");

      const [newSource] = await db
        .insert(sources)
        .values({
          name,
          url,
          displayOrder: displayOrder || 0,
          isActive: isActive !== false,
          vectorStoreFileId: vectorStoreFileId || null,
        })
        .returning();

      console.log(`[admin] Created new source: ${newSource.name}${vectorStoreFileId ? ' with vector file ID: ' + vectorStoreFileId : ''}`);
      res.json({ success: true, source: newSource });
    } catch (error) {
      console.error("[admin] Error creating source:", error);
      res.status(500).json({ error: "Failed to create source" });
    }
  });

  // Update a source (admin only + CSRF protected)
  server.put('/api/admin/sources/:id', isAdmin, verifyCsrfToken, async (req: any, res) => {
    try {
      const { id } = req.params;
      const { name, url, displayOrder, isActive } = req.body;

      if (!name || !url) {
        return res.status(400).json({ error: "name and url are required" });
      }

      const { db } = await import("../db/index");
      const { sources } = await import("../db/schema");
      const { eq } = await import("drizzle-orm");

      const [updatedSource] = await db
        .update(sources)
        .set({
          name,
          url,
          displayOrder,
          isActive,
          updatedAt: new Date(),
        })
        .where(eq(sources.id, id))
        .returning();

      if (!updatedSource) {
        return res.status(404).json({ error: "Source not found" });
      }

      console.log(`[admin] Updated source: ${updatedSource.name}`);
      res.json({ success: true, source: updatedSource });
    } catch (error) {
      console.error("[admin] Error updating source:", error);
      res.status(500).json({ error: "Failed to update source" });
    }
  });

  // Delete a source (admin only + CSRF protected)
  server.delete('/api/admin/sources/:id', isAdmin, verifyCsrfToken, async (req: any, res) => {
    try {
      const { id } = req.params;

      const { db } = await import("../db/index");
      const { sources } = await import("../db/schema");
      const { eq } = await import("drizzle-orm");

      const [deletedSource] = await db
        .delete(sources)
        .where(eq(sources.id, id))
        .returning();

      if (!deletedSource) {
        return res.status(404).json({ error: "Source not found" });
      }

      console.log(`[admin] Deleted source: ${deletedSource.name}`);
      res.json({ success: true });
    } catch (error) {
      console.error("[admin] Error deleting source:", error);
      res.status(500).json({ error: "Failed to delete source" });
    }
  });


  // All other routes handled by Next.js
  server.use((req, res) => {
    return handle(req, res);
  });

  server.listen(port, hostname, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
  });
});