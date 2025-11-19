# Overview

This project is AskAML, a freemium AML/CFT compliance chatbot built with Next.js. It offers a conversational AI experience with a true freemium model (1,000 free tokens/month) and two paid subscription tiers with metered overage billing. The application tracks OpenAI usage server-side for accurate token counting and quota enforcement. Users can upload documents (PDF, DOC, DOCX, TXT) to chat about with the AI agent, with documents stored temporarily in OpenAI vector stores for the duration of the conversation.

# User Preferences

Preferred communication style: Simple, everyday language.

# Data Storage

All data is stored in Supabase:

**Database**: Supabase Postgres is accessed via Drizzle ORM using postgres.js client with SSL (`ssl: 'require'`). Connection is managed through `lib/supabaseClient.ts` which exports a configured Drizzle instance. All tables (users, threads, messages, usage_logs, sessions) are in Supabase Postgres. The `db/index.ts` file re-exports this Drizzle instance, and `server/storage.ts` uses it for all user data operations.

**Profile Pictures**: Uploaded to Supabase Storage in the 'avatars' bucket using the service role client. Files are uploaded via multer's memory storage (no local file persistence), then sent to Supabase Storage with unique filenames (`userId-timestamp.ext`). Public URLs from Supabase Storage are stored in the users table's `profileImageUrl` field.

**File Uploads**: Profile pictures use multer.memoryStorage() with no file system persistence, then are uploaded to Supabase Storage. Document uploads for AI conversations use multer.memoryStorage() and are sent directly to OpenAI's API to create temporary vector stores. Each conversation can have its own vector store containing uploaded documents, stored in the `threads.vectorStoreId` field. Vector stores are cleaned up (best-effort) when users switch threads or start new chats via the `/api/cleanup-vector-store` endpoint.

# System Architecture

## Frontend
The frontend uses Next.js 15 (App Router) with React 19 and TypeScript, styled with Tailwind CSS v4 and CSS variables for theming in a light-mode only interface.

**UI Design:** Features a clean, light-mode design with CSS variables for consistent styling.
**Chat Interface:** A custom `ChatPanel` component provides a modern chat UI including a header bar, collapsible sidebar for thread history, message display with streaming AI responses, Markdown rendering for assistant messages, and a user input area. Notification banners indicate overage usage or chat locked states.
**Icon Components:** Reusable SVG icons (`components/Icons.tsx`) are provided.
**Account Management:** The `AccountModal` displays user profile, plan, and usage statistics. Users can update their profile picture, manage subscriptions, and log out.
**Terms and Conditions:** The `TermsModal` enforces mandatory acceptance of terms upon first signup, tracking acceptance in the database and granting free tokens.
**Login and Account Management:** Supabase Auth is used for secure authentication with email/password and Google OAuth, redirecting to a dedicated `/login` page.
**Admin Dashboard:** A secure admin panel at `/admin` accessible only to casey@seamless-aml.com. Features a tabbed interface with two sections:
- **User Management Tab:** View all users with token balances, add tokens to users, reset monthly usage, and monitor subscription status
- **Official Sources Tab:** Full CRUD management of official AML/CFT source documents (add, edit, delete, toggle active status). Active sources are automatically loaded before each chat request and passed to the AI agents as the ONLY approved sources for citations
Protected with CSRF tokens (httpOnly cookies, sameSite=strict) and automatic token refresh on expiration. Admin link appears in chat header (top right) only for the super admin.

## Backend
The backend is a hybrid Express.js and Next.js server. Express handles API routes requiring session access (e.g., chat, user data, Stripe integration), while Next.js manages the frontend and authentication routes. Supabase Auth handles server-side session validation.

**Chat Endpoint (`/api/chat`):** Receives user messages, retrieves conversation history, calls an OpenAI Agents SDK workflow with multi-agent routing (router → AML Agent NZ or AML Audit Finding), and streams the AI response via Server-Sent Events (SSE). It tracks estimated token usage, saves messages and token counts, and updates thread metadata.
**Profile Update Endpoint (`/api/update-profile`):** Handles profile picture uploads, converting images to base64 and storing them in the user's profile.
**Token Tracking:** Usage is tracked based on estimated OpenAI tokens (input and output). Free tier users receive 1,000 tokens. Paid users receive an initial token quota (50,000 for Standard, 120,000 for Premium) with metered billing for overage. An atomic SQL UPDATE prevents race conditions in token consumption.
**Plan Management:** Stripe checkout sessions attach base monthly and metered overage prices. Stripe webhooks update user plans and token allocations.
**Thread History:** `threads` and `messages` database tables store conversation history, allowing for chronological display and retrieval of full conversations.
**Subscription Cancellation:** Users can cancel subscriptions via the Account Modal, triggering a Stripe cancellation and database update.

## Database
Supabase PostgreSQL is used for all data storage, accessed via `drizzle-orm/postgres-js` with SSL. Drizzle ORM defines schemas for `users`, `usage_logs`, `threads`, `messages`, `sessions`, and `sources`. The database connection is managed centrally through `lib/supabaseClient.ts`, which creates a postgres.js client with `ssl: 'require'` and wraps it with Drizzle. All storage operations in `server/storage.ts` use this Drizzle instance to query Supabase tables directly.

**Sources Table**: Stores official AML/CFT documents with their names and URLs for proper citation formatting. The table includes fields for display order and an `isActive` flag. Active sources are fetched before each chat request and passed to the AI agents via `context.additional_context.sources`, enabling agents to cite specific documents with proper hyperlinks.

## Agent Workflow Architecture
The application uses a multi-agent system built on OpenAI's Agents SDK:
**Router Agent:** Directs user queries to either the "AML Audit Finding" agent or the "AML Agent NZ" based on keywords.
**AML Agent NZ:** Provides general AML/CFT guidance for New Zealand companies, using the default vector store (`vs_691297651a848191a8bccb18ab6e37f7`) plus any conversation-specific uploaded documents. Uses British spelling, clear and direct language, and formats citations as Markdown hyperlinks.
**AML Audit Finding:** Specialises in writing and reviewing audit findings with strict formatting, using the default vector store plus any conversation-specific uploaded documents. Uses British spelling, clear and direct language, and formats citations as Markdown hyperlinks.
**Document Upload Flow:** When users upload documents, they are sent to `/api/upload-files`, which creates an OpenAI vector store and returns its ID. This ID is stored in the `threads.vectorStoreId` field and passed to the agent workflow via the `customVectorStoreId` parameter, allowing agents to search both the default knowledge base and user-uploaded documents.
**Citation Formatting:** Both agents receive a list of official source documents from the `sources` table via `additional_context.sources`. Agents format citations as Markdown hyperlinks within the main answer (e.g., `[AML/CFT Act](URL)`) and include a "Sources" section at the end listing each document with specific sections referenced. User-uploaded files are cited without URLs.

# External Dependencies

-   **Supabase**: For authentication (`@supabase/supabase-js`, `@supabase/ssr`) with email/password and Google OAuth. Requires `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
-   **OpenAI Services**: OpenAI Agents SDK (`@openai/agents`) for multi-agent workflows. Uses `gpt-4.1` and `gpt-5-chat-latest` models, and a file search tool with vector store ID `vs_691297651a848191a8bccb18ab6e37f7`. Requires `OPENAI_API_KEY`.
-   **Stripe**: For billing meters and subscription management. Requires `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`, and `STRIPE_METERED_PRICE_ID`.
-   **Environment Variables**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`, `STRIPE_METERED_PRICE_ID`, `ADMIN_API_KEY`.
-   **Browser APIs**: LocalStorage, matchMedia, Cookies.