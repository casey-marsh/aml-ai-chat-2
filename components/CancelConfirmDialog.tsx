"use client";

interface CancelConfirmDialogProps {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading?: boolean;
}

export default function CancelConfirmDialog({
  isOpen,
  onConfirm,
  onCancel,
  isLoading = false,
}: CancelConfirmDialogProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={isLoading ? undefined : onCancel}
      />
      <div className="relative z-10 w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center gap-3">
          <div className="rounded-full bg-red-100 p-3">
            <svg
              className="h-6 w-6 text-red-600"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          </div>
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              Cancel Subscription?
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              This action cannot be undone.
            </p>
          </div>
        </div>

        <div className="mb-6 rounded-lg bg-slate-50 p-4">
          <p className="text-sm text-slate-700">
            Your subscription will be canceled immediately and you will lose access to:
          </p>
          <ul className="mt-2 space-y-1 text-sm text-slate-600">
            <li className="flex items-start gap-2">
              <span className="mt-1 text-red-500">•</span>
              <span>Monthly included tokens</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 text-red-500">•</span>
              <span>Ability to use additional tokens</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 text-red-500">•</span>
              <span>Premium features and support</span>
            </li>
          </ul>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={isLoading}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Keep Subscription
          </button>
          <button
            onClick={onConfirm}
            disabled={isLoading}
            className="flex-1 rounded-lg bg-red-600 px-4 py-2.5 font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <span className="flex items-center justify-center gap-2">
                <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Canceling...
              </span>
            ) : (
              "Cancel Plan"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
