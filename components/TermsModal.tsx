"use client";

import { useState, useEffect } from "react";

type TermsModalProps = {
  isOpen: boolean;
  onAccept: () => void;
};

export function TermsModal({ isOpen, onAccept }: TermsModalProps) {
  const [hasReadTerms, setHasReadTerms] = useState(false);
  const [hasAgreed, setHasAgreed] = useState(false);
  const [termsText, setTermsText] = useState("");
  const [isAccepting, setIsAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/legal/terms-and-conditions.txt")
      .then((res) => res.text())
      .then((text) => setTermsText(text))
      .catch(() => setError("Failed to load terms and conditions"));
  }, []);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.target as HTMLDivElement;
    const scrolledToBottom =
      target.scrollHeight - target.scrollTop <= target.clientHeight + 10;
    if (scrolledToBottom) {
      setHasReadTerms(true);
    }
  };

  const handleAccept = async () => {
    if (!hasAgreed) return;

    setIsAccepting(true);
    setError(null);

    try {
      const response = await fetch("/api/accept-terms", {
        method: "POST",
        credentials: "include",
      });

      if (response.ok) {
        onAccept();
      } else {
        const data = await response.json();
        throw new Error(data.error || "Failed to accept terms");
      }
    } catch (err: any) {
      setError(err.message || "Failed to accept terms");
    } finally {
      setIsAccepting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[100] p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-2xl font-semibold text-gray-900">
            Terms and Conditions
          </h2>
          <p className="text-sm text-gray-600 mt-1">
            Please read and accept the terms to continue
          </p>
        </div>

        <div
          className="flex-1 overflow-y-auto px-6 py-4 text-sm text-gray-700 whitespace-pre-wrap"
          onScroll={handleScroll}
        >
          {termsText || "Loading terms and conditions..."}
        </div>

        {!hasReadTerms && termsText && (
          <div className="px-6 py-2 text-xs text-amber-600 bg-amber-50">
            Please scroll to the bottom to read all terms
          </div>
        )}

        <div className="px-6 py-4 border-t border-gray-200">
          <label className="flex items-start gap-3 mb-4 cursor-pointer">
            <input
              type="checkbox"
              checked={hasAgreed}
              onChange={(e) => setHasAgreed(e.target.checked)}
              disabled={!hasReadTerms}
              className="mt-1 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
            />
            <span className="text-sm text-gray-700">
              I have read and agree to the Terms and Conditions
            </span>
          </label>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-600">
              {error}
            </div>
          )}

          <button
            onClick={handleAccept}
            disabled={!hasAgreed || isAccepting}
            className="w-full py-2 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white font-medium rounded transition-colors"
          >
            {isAccepting ? "Accepting..." : "Accept and Continue"}
          </button>
        </div>
      </div>
    </div>
  );
}
