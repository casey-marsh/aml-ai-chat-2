import type { Request, Response, NextFunction } from "express";
import crypto from "crypto";

const CSRF_TOKEN_LENGTH = 32;
const CSRF_COOKIE_NAME = "csrf_token";

export function generateCsrfToken(res: Response): string {
  const token = crypto.randomBytes(CSRF_TOKEN_LENGTH).toString("hex");
  
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
  });
  
  return token;
}

export function verifyCsrfToken(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const cookieToken = req.cookies[CSRF_COOKIE_NAME];
  const headerToken = req.headers["x-csrf-token"] as string;

  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    return res.status(403).json({ 
      error: "Invalid CSRF token. Please refresh the page and try again." 
    });
  }

  next();
}
