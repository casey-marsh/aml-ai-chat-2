import type { Request, Response, NextFunction } from "express";
import { createServerClient } from "@supabase/ssr";
import { storage } from "./storage";

export async function getSupabaseUser(req: Request, res: Response) {
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return Object.entries(req.cookies).map(([name, value]) => ({
            name,
            value: value as string,
          }));
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            res.cookie(name, value, options);
          });
        },
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  return user;
}

export async function isAuthenticated(
  req: any,
  res: Response,
  next: NextFunction
) {
  const user = await getSupabaseUser(req, res);

  if (!user) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  await storage.upsertUser({
    id: user.id,
    email: user.email || "",
    displayName: user.user_metadata?.full_name || user.user_metadata?.name,
    profileImageUrl: user.user_metadata?.avatar_url,
  });

  req.user = {
    claims: {
      sub: user.id,
      email: user.email,
    },
  };

  next();
}
