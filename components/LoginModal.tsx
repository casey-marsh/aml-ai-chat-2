"use client";

import { useEffect, useState } from "react";
import { Auth } from "@supabase/auth-ui-react";
import { ThemeSupa } from "@supabase/auth-ui-shared";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";

type LoginModalProps = {
  onClose?: () => void;
};

export function LoginModal({ onClose }: LoginModalProps) {
  const [supabase] = useState(() => createClient());
  const [redirectUrl, setRedirectUrl] = useState('');
  const router = useRouter();

  useEffect(() => {
    // Set redirect URL on mount to avoid hydration mismatch
    setRedirectUrl(`${window.location.origin}/auth/callback`);

    // Listen for auth state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        // Refresh the page to update user state
        router.refresh();
        // Close the modal
        if (onClose) {
          onClose();
        }
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase, router, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <h2 className="mb-2 text-2xl font-bold text-slate-900">
            Sign in to continue
          </h2>
          <p className="text-slate-600">
            Get 1,000 free tokens per month
          </p>
        </div>

        {redirectUrl && (
          <Auth
            supabaseClient={supabase}
            appearance={{
              theme: ThemeSupa,
              variables: {
                default: {
                  colors: {
                    brand: "rgb(59, 130, 246)",
                    brandAccent: "rgb(37, 99, 235)",
                  },
                },
              },
            }}
            providers={["google"]}
            redirectTo={redirectUrl}
            theme="light"
          />
        )}
      </div>
    </div>
  );
}
