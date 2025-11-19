import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteURL } from "@/lib/supabase/utils";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";
  const siteURL = getSiteURL();

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return NextResponse.redirect(`${siteURL}${next}`);
    }
  }

  return NextResponse.redirect(`${siteURL}/?error=` + encodeURIComponent("Authentication failed"));
}
