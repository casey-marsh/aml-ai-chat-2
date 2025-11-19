"use client";

import { useState } from "react";

type PaymentSetupModalProps = {
  onClose?: () => void;
};

export function PaymentSetupModal({ onClose }: PaymentSetupModalProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddPaymentMethod = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/setup-payment', {
        method: 'POST',
        credentials: 'include',
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to start payment setup');
      }

      const { url } = await response.json();
      
      if (url) {
        window.location.href = url;
      } else {
        throw new Error('No checkout URL received');
      }
    } catch (err) {
      console.error('Payment setup error:', err);
      setError(err instanceof Error ? err.message : 'Failed to setup payment');
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <div className="mb-4 flex justify-center">
            <div className="rounded-full bg-blue-100 p-3">
              <svg
                className="h-8 w-8 text-blue-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"
                />
              </svg>
            </div>
          </div>
          
          <h2 className="mb-2 text-2xl font-bold text-slate-900">
            Add payment method
          </h2>
          <p className="text-slate-600">
            Get 1,000 free tokens per month. No charge until you upgrade.
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-lg bg-red-50 p-4 text-sm text-red-600">
            {error}
          </div>
        )}

        <div className="mb-6 space-y-3 rounded-lg bg-slate-50 p-4">
          <div className="flex items-start gap-3">
            <svg
              className="h-5 w-5 text-green-600 mt-0.5"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                clipRule="evenodd"
              />
            </svg>
            <div>
              <p className="font-medium text-slate-900">
                1,000 free tokens per month
              </p>
              <p className="text-sm text-slate-600">
                Resets every month automatically
              </p>
            </div>
          </div>
          
          <div className="flex items-start gap-3">
            <svg
              className="h-5 w-5 text-green-600 mt-0.5"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                clipRule="evenodd"
              />
            </svg>
            <div>
              <p className="font-medium text-slate-900">
                No charge today
              </p>
              <p className="text-sm text-slate-600">
                We just need to verify your payment method
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <svg
              className="h-5 w-5 text-green-600 mt-0.5"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                clipRule="evenodd"
              />
            </svg>
            <div>
              <p className="font-medium text-slate-900">
                Easy upgrade anytime
              </p>
              <p className="text-sm text-slate-600">
                $40 NZD/month for 50,000 tokens + extras
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={handleAddPaymentMethod}
          disabled={isLoading}
          className="w-full rounded-lg bg-blue-600 px-6 py-3 font-semibold text-white transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? 'Loading...' : 'Add Payment Method'}
        </button>

        <p className="mt-4 text-center text-xs text-slate-500">
          Secured by Stripe. Your card will not be charged.
        </p>
      </div>
    </div>
  );
}
