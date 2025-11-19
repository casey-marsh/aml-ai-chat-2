/**
 * Get the canonical site URL for OAuth redirects and callbacks
 * Reads from NEXT_PUBLIC_SITE_URL environment variable or automatically detects Replit domain
 */
export function getSiteURL(): string {
  // Check for explicit environment variable first
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL;
  }

  // Auto-detect Replit domain
  if (process.env.REPLIT_DOMAINS) {
    return `https://${process.env.REPLIT_DOMAINS}`;
  }

  // Fallback for local development
  if (process.env.NODE_ENV === 'development') {
    return 'http://localhost:5000';
  }

  // Production fallback - this should not be reached if NEXT_PUBLIC_SITE_URL is set
  throw new Error('NEXT_PUBLIC_SITE_URL environment variable is required in production');
}
