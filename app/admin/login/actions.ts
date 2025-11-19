"use server";

import { cookies } from "next/headers";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";

const ADMIN_SESSION_COOKIE = "admin_session";
const COOKIE_MAX_AGE = 60 * 60 * 24; // 24 hours

// Generate a secure session token with HMAC signature
function createSessionToken(): string {
  const adminKey = process.env.ADMIN_API_KEY;
  if (!adminKey) {
    throw new Error("Admin API key not configured");
  }

  // Create a random session ID with timestamp
  const sessionId = randomBytes(32).toString("hex");
  const timestamp = Date.now().toString();
  const payload = `${sessionId}:${timestamp}`;

  // Sign with HMAC using admin key
  const hmac = createHmac("sha256", adminKey);
  hmac.update(payload);
  const signature = hmac.digest("hex");

  return `${payload}:${signature}`;
}

// Verify the session token signature and expiration
function verifySessionToken(token: string): boolean {
  const adminKey = process.env.ADMIN_API_KEY;
  if (!adminKey) {
    return false;
  }

  try {
    const parts = token.split(":");
    if (parts.length !== 3) {
      return false;
    }

    const [sessionId, timestamp, signature] = parts;
    const payload = `${sessionId}:${timestamp}`;

    // Verify HMAC signature using timing-safe comparison
    const hmac = createHmac("sha256", adminKey);
    hmac.update(payload);
    const expectedSignature = hmac.digest("hex");

    // Use constant-time comparison to prevent timing attacks
    if (signature.length !== expectedSignature.length) {
      return false;
    }

    const signatureBuffer = Buffer.from(signature, "hex");
    const expectedBuffer = Buffer.from(expectedSignature, "hex");

    if (!timingSafeEqual(signatureBuffer, expectedBuffer)) {
      return false;
    }

    // Check expiration (24 hours)
    const tokenAge = Date.now() - parseInt(timestamp);
    if (tokenAge > COOKIE_MAX_AGE * 1000) {
      return false;
    }

    return true;
  } catch (error) {
    return false;
  }
}

export async function loginAction(password: string) {
  const adminKey = process.env.ADMIN_API_KEY;

  if (!adminKey) {
    throw new Error("Admin API key not configured");
  }

  if (password === adminKey) {
    // Generate secure signed session token
    const sessionToken = createSessionToken();

    // Set secure HTTP-only cookie
    const cookieStore = await cookies();
    cookieStore.set(ADMIN_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: COOKIE_MAX_AGE,
      path: "/",
    });

    return { success: true };
  }

  return { success: false };
}

export async function logoutAction() {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_SESSION_COOKIE);
}

// Helper to check if user is authenticated
export async function isAuthenticated() {
  const cookieStore = await cookies();
  const session = cookieStore.get(ADMIN_SESSION_COOKIE);
  
  if (!session?.value) {
    return false;
  }

  return verifySessionToken(session.value);
}
