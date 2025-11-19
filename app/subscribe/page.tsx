"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

export default function SubscribePage() {
  const searchParams = useSearchParams();
  const plan = (searchParams.get("plan") as "standard" | "premium") || "standard";
  
  const [user, setUser] = useState<{ email?: string; name?: string } | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const planDetails = {
    standard: {
      price: 40,
      messages: 100,
      color: "blue",
    },
    premium: {
      price: 100,
      messages: 300,
      color: "purple",
    },
  }[plan];

  const handleSubscribe = async (userData?: { email?: string; name?: string }) => {
    const currentUser = userData || user;
    if (!currentUser) return;

    setCreating(true);
    setError(null);

    try {
      const res = await fetch("/api/create-stripe-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to create checkout session");
      }

      if (data.url) {
        window.location.href = data.url;
      } else {
        throw new Error("No checkout URL returned");
      }
    } catch (err: any) {
      setError(err.message);
      setCreating(false);
    }
  };

  useEffect(() => {
    fetch("/api/auth/user")
      .then((res) => {
        if (!res.ok) {
          window.location.href = "/api/login";
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (data) {
          setUser(data);
          handleSubscribe(data);
        }
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
        window.location.href = "/api/login";
      });
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="text-center">
          <div className="mb-4 h-12 w-12 animate-spin rounded-full border-4 border-blue-600 border-t-transparent mx-auto"></div>
          <p className="text-slate-600 dark:text-slate-400">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-900">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl dark:bg-slate-800">
        <div className="mb-4 flex items-center gap-2">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Subscribe to {plan === "premium" ? "Premium" : "Standard"}
          </h1>
          {plan === "premium" && (
            <span className="rounded-full bg-purple-600 px-2 py-1 text-xs font-semibold text-white">
              Best Value
            </span>
          )}
        </div>
        <p className="mb-6 text-slate-600 dark:text-slate-400">
          Unlock unlimited access to the AI assistant with our monthly
          subscription.
        </p>

        <div className="mb-8 rounded-lg bg-slate-50 p-6 dark:bg-slate-900">
          <div className="mb-4 flex items-baseline justify-between">
            <span className="text-4xl font-bold text-slate-900 dark:text-white">
              ${planDetails.price}
              <span className="ml-1 text-lg font-normal text-slate-600 dark:text-slate-400">
                NZD
              </span>
            </span>
            <span className="text-sm text-slate-600 dark:text-slate-400">
              per month
            </span>
          </div>

          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <svg
                className="mt-0.5 h-5 w-5 flex-shrink-0 text-green-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  {planDetails.messages} AI chat requests included
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {plan === "premium" ? "3x the messages for power users" : "Perfect for regular use throughout the month"}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <svg
                className="mt-0.5 h-5 w-5 flex-shrink-0 text-green-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Extra requests: $0.50 NZD each
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Only pay for what you use beyond the included amount
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <svg
                className="mt-0.5 h-5 w-5 flex-shrink-0 text-green-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Document upload & search
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Upload PDFs and documents for AI analysis
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <svg
                className="mt-0.5 h-5 w-5 flex-shrink-0 text-green-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Cancel anytime
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No long-term commitment required
                </p>
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg bg-red-50 p-4 text-sm text-red-800 dark:bg-red-900/20 dark:text-red-400">
            {error}
          </div>
        )}

        <button
          onClick={() => handleSubscribe()}
          disabled={creating}
          className={`w-full rounded-lg px-4 py-3 font-semibold text-white transition-colors disabled:opacity-50 ${
            plan === "premium"
              ? "bg-purple-600 hover:bg-purple-700"
              : "bg-blue-600 hover:bg-blue-700"
          }`}
        >
          {creating ? "Creating checkout..." : `Subscribe to ${plan === "premium" ? "Premium" : "Standard"}`}
        </button>

        <p className="mt-4 text-center text-sm text-slate-500 dark:text-slate-400">
          Secured by Stripe · Cancel anytime
        </p>
      </div>
    </div>
  );
}
