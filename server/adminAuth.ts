import type { Request, Response, NextFunction } from "express";
import { getSupabaseUser } from "./supabaseAuth";

const SUPER_ADMIN_EMAIL = "casey@seamless-aml.com";

export async function isAdmin(
  req: any,
  res: Response,
  next: NextFunction
) {
  const user = await getSupabaseUser(req, res);

  if (!user || user.email !== SUPER_ADMIN_EMAIL) {
    return res.status(403).json({ message: "Access denied. Admin only." });
  }

  req.user = {
    claims: {
      sub: user.id,
      email: user.email,
    },
  };

  next();
}
