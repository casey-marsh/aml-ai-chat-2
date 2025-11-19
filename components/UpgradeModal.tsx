"use client";

import { useState } from "react";

type UpgradeInfo = {
  type: "free_tier_limit" | "subscription_required" | "overage_usage";
  message: string;
  used?: number;
  limit?: number;
};

type UpgradeModalProps = {
  info: UpgradeInfo | null;
  onClose: () => void;
  onRetry?: () => void;
};

type PlanTier = "standard" | "premium";

export function UpgradeModal({ info, onClose, onRetry }: UpgradeModalProps) {
  const [selectedPlan, setSelectedPlan] = useState<PlanTier>("standard");
  const [isCreatingCheckout, setIsCreatingCheckout] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  if (!info || info.type === 'overage_usage') return null;

  const isFreeLimit = info.type === "free_tier_limit";
  const title = isFreeLimit
    ? "Free Trial Complete"
    : "Subscription Required";
  const description = info.message;

  const handleSubscribe = async () => {
    setIsCreatingCheckout(true);
    setError(null);

    try {
      const response = await fetch("/api/create-stripe-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: selectedPlan }),
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to create checkout session");
      }

      if (data.url) {
        window.location.href = data.url;
      } else {
        throw new Error("No checkout URL returned");
      }
    } catch (err: any) {
      setError(err.message);
      setIsCreatingCheckout(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div 
        className="mx-auto w-full max-w-2xl rounded-2xl p-6 shadow-2xl"
        style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-2xl font-semibold" style={{ color: 'var(--foreground)' }}>
            {title}
          </h2>
          <button
            onClick={onClose}
            disabled={isCreatingCheckout}
            className="rounded-lg p-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ color: 'var(--foreground)', opacity: 0.6 }}
            onMouseOver={(e) => {
              if (!isCreatingCheckout) {
                e.currentTarget.style.background = 'var(--surface-hover)';
                e.currentTarget.style.opacity = '1';
              }
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.background = 'var(--surface)';
              e.currentTarget.style.opacity = '0.6';
            }}
            aria-label="Close"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <p className="mb-6" style={{ color: 'var(--foreground)', opacity: 0.8 }}>
          {description}
        </p>

        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          <button
            onClick={() => setSelectedPlan("standard")}
            className="relative rounded-xl p-5 text-left transition-all"
            style={{
              background: selectedPlan === "standard" ? 'rgba(59, 130, 246, 0.1)' : 'var(--background)',
              border: selectedPlan === "standard" ? '2px solid var(--primary)' : '1px solid var(--border)',
            }}
          >
            {selectedPlan === "standard" && (
              <div className="absolute right-3 top-3">
                <svg className="h-6 w-6" style={{ color: 'var(--primary)' }} fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
              </div>
            )}
            <h3 className="mb-1 text-lg font-semibold" style={{ color: 'var(--foreground)' }}>
              Standard
            </h3>
            <div className="mb-4">
              <span className="text-3xl font-bold" style={{ color: 'var(--foreground)' }}>$40</span>
              <span style={{ color: 'var(--foreground)', opacity: 0.7 }}> NZD/month</span>
            </div>
            <ul className="space-y-2 text-sm" style={{ color: 'var(--foreground)', opacity: 0.8 }}>
              <li className="flex items-center gap-2">
                <svg className="h-4 w-4" style={{ color: '#10b981' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="font-semibold" style={{ color: 'var(--foreground)' }}>50,000 tokens/month</span>
              </li>
              <li className="flex items-center gap-2">
                <svg className="h-4 w-4" style={{ color: '#10b981' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span>$0.68 NZD per 1,000 extra tokens</span>
              </li>
              <li className="flex items-center gap-2">
                <svg className="h-4 w-4" style={{ color: '#10b981' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span>File uploads & search</span>
              </li>
            </ul>
          </button>

          <button
            onClick={() => setSelectedPlan("premium")}
            className="relative rounded-xl p-5 text-left transition-all"
            style={{
              background: selectedPlan === "premium" ? 'rgba(147, 51, 234, 0.1)' : 'var(--background)',
              border: selectedPlan === "premium" ? '2px solid #9333ea' : '1px solid var(--border)',
            }}
          >
            {selectedPlan === "premium" && (
              <div className="absolute right-3 top-3">
                <svg className="h-6 w-6" style={{ color: '#9333ea' }} fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
              </div>
            )}
            <div className="mb-1 flex items-center gap-2">
              <h3 className="text-lg font-semibold" style={{ color: 'var(--foreground)' }}>
                Premium
              </h3>
              <span className="rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: '#9333ea' }}>
                Best Value
              </span>
            </div>
            <div className="mb-4">
              <span className="text-3xl font-bold" style={{ color: 'var(--foreground)' }}>$100</span>
              <span style={{ color: 'var(--foreground)', opacity: 0.7 }}> NZD/month</span>
            </div>
            <ul className="space-y-2 text-sm" style={{ color: 'var(--foreground)', opacity: 0.8 }}>
              <li className="flex items-center gap-2">
                <svg className="h-4 w-4" style={{ color: '#10b981' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="font-semibold" style={{ color: 'var(--foreground)' }}>120,000 tokens/month</span>
              </li>
              <li className="flex items-center gap-2">
                <svg className="h-4 w-4" style={{ color: '#10b981' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span>$0.68 NZD per 1,000 extra tokens</span>
              </li>
              <li className="flex items-center gap-2">
                <svg className="h-4 w-4" style={{ color: '#10b981' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span>File uploads & search</span>
              </li>
            </ul>
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg p-4 text-sm" style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444' }}>
            {error}
          </div>
        )}

        <div className="flex flex-col gap-3">
          <button
            onClick={handleSubscribe}
            disabled={isCreatingCheckout}
            className="flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 font-semibold text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ background: selectedPlan === "premium" ? '#9333ea' : 'var(--primary)' }}
            onMouseOver={(e) => {
              if (!isCreatingCheckout) {
                e.currentTarget.style.background = selectedPlan === "premium" ? '#7e22ce' : 'var(--primary-hover)';
              }
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.background = selectedPlan === "premium" ? '#9333ea' : 'var(--primary)';
            }}
          >
            {isCreatingCheckout ? (
              <>
                <svg className="h-5 w-5 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span>Redirecting to checkout...</span>
              </>
            ) : (
              `Subscribe to ${selectedPlan === "premium" ? "Premium" : "Standard"}`
            )}
          </button>
          <button
            onClick={onClose}
            disabled={isCreatingCheckout}
            className="w-full rounded-lg px-4 py-3 font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ 
              background: 'var(--background)', 
              color: 'var(--foreground)', 
              border: '1px solid var(--border)' 
            }}
            onMouseOver={(e) => {
              if (!isCreatingCheckout) {
                e.currentTarget.style.background = 'var(--surface-hover)';
              }
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.background = 'var(--background)';
            }}
          >
            {isFreeLimit ? "Maybe Later" : "Cancel"}
          </button>
        </div>
      </div>
    </div>
  );
}
