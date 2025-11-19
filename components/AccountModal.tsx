"use client";

import { useState, useEffect } from "react";
import CancelConfirmDialog from "./CancelConfirmDialog";
import { Avatar } from "./Avatar";

type User = {
  id: string;
  email: string;
  displayName?: string;
  profileImageUrl?: string;
  plan?: string;
  subscriptionStatus?: string;
  hasPaymentMethod: boolean;
  includedRemaining: number;
  includedUsedThisMonth: number;
  extraUsedThisMonth: number;
};

type AccountModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onUpgrade: () => void;
  onProfileUpdate?: () => void;
};

export function AccountModal({ isOpen, onClose, onUpgrade, onProfileUpdate }: AccountModalProps) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUsageDetails, setShowUsageDetails] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      fetchUserData();
    }
  }, [isOpen]);

  const fetchUserData = async () => {
    try {
      setIsLoading(true);
      const response = await fetch("/api/auth/user", {
        credentials: "include",
      });
      
      if (response.ok) {
        const data = await response.json();
        setUser(data.user);
      }
    } catch (error) {
      console.error("Failed to fetch user data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelSubscription = async () => {
    setIsCanceling(true);
    setError(null);

    try {
      const response = await fetch("/api/cancel-subscription", {
        method: "POST",
        credentials: "include",
      });

      const data = await response.json();

      if (response.ok) {
        await fetchUserData();
        setShowCancelDialog(false);
      } else {
        throw new Error(data.error || "Failed to cancel subscription");
      }
    } catch (err: any) {
      setError(err.message || "Failed to cancel subscription");
    } finally {
      setIsCanceling(false);
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    setError(null);

    try {
      const { signOut } = await import("@/app/login/actions");
      await signOut();
    } catch (err: any) {
      setError(err.message || "Failed to logout. Please try again.");
      setIsLoggingOut(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        setError('Please select an image file');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setError('Image must be smaller than 5MB');
        return;
      }
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setError(null);
    }
  };

  const handleSaveProfile = async () => {
    if (!selectedFile) {
      setError('Please select an image file');
      return;
    }

    setIsSavingProfile(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('profileImage', selectedFile);

      const response = await fetch("/api/update-profile", {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      if (response.ok) {
        await fetchUserData();
        setIsEditingProfile(false);
        setSelectedFile(null);
        if (previewUrl) {
          URL.revokeObjectURL(previewUrl);
          setPreviewUrl(null);
        }
        // Notify parent component to refresh user data
        if (onProfileUpdate) {
          onProfileUpdate();
        }
      } else {
        const data = await response.json();
        throw new Error(data.error || "Failed to update profile");
      }
    } catch (err: any) {
      setError(err.message || "Failed to update profile");
    } finally {
      setIsSavingProfile(false);
    }
  };

  if (!isOpen) return null;

  const getPlanDetails = () => {
    if (!user) return { name: "Loading...", limit: 0, color: "slate" };
    
    if (user.plan === "premium") {
      return { name: "Premium", limit: 120000, color: "purple" };
    } else if (user.plan === "standard") {
      return { name: "Standard", limit: 50000, color: "blue" };
    } else {
      return { name: "Free Tier", limit: 1000, color: "green" };
    }
  };

  const planDetails = getPlanDetails();
  const totalUsed = user ? user.includedUsedThisMonth + user.extraUsedThisMonth : 0;
  const usagePercentage = planDetails.limit > 0 ? Math.min((totalUsed / planDetails.limit) * 100, 100) : 0;
  const isPaidPlan = user?.plan === "standard" || user?.plan === "premium";
  const canUpgrade = !isPaidPlan || user?.plan === "standard";

  const getUserName = () => {
    if (!user) return "";
    if (user.displayName) {
      return user.displayName;
    }
    return user.email.split("@")[0];
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="mx-4 w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-2xl font-semibold text-slate-900">
            Account
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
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

        {isLoading ? (
          <div className="py-8 text-center">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-slate-300 border-t-blue-600"></div>
            <p className="mt-4 text-slate-600">Loading account info...</p>
          </div>
        ) : user ? (
          <div className="space-y-6">
            {/* Profile Section */}
            <div>
              <div className="flex items-center gap-4 mb-4">
                <Avatar 
                  displayName={user.displayName}
                  email={user.email}
                  profileImageUrl={user.profileImageUrl}
                  size="lg"
                />
                <div className="flex-1">
                  <p className="text-lg font-semibold text-slate-900">{getUserName()}</p>
                  <p className="text-sm text-slate-600">{user.email}</p>
                </div>
              </div>

              {isEditingProfile ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-600 mb-2">
                      Choose Profile Photo
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileSelect}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                    />
                    <p className="text-xs text-slate-500 mt-1">
                      Select an image file (max 5MB)
                    </p>
                  </div>
                  {previewUrl && (
                    <div className="flex justify-center">
                      <img
                        src={previewUrl}
                        alt="Preview"
                        className="w-24 h-24 rounded-full object-cover border-2 border-slate-200"
                      />
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={handleSaveProfile}
                      disabled={isSavingProfile || !selectedFile}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 text-sm font-medium"
                    >
                      {isSavingProfile ? "Saving..." : "Save"}
                    </button>
                    <button
                      onClick={() => {
                        setIsEditingProfile(false);
                        setSelectedFile(null);
                        if (previewUrl) {
                          URL.revokeObjectURL(previewUrl);
                          setPreviewUrl(null);
                        }
                      }}
                      disabled={isSavingProfile}
                      className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300 transition-colors disabled:opacity-50 text-sm font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => {
                    setIsEditingProfile(true);
                  }}
                  className="text-sm text-blue-600 hover:text-blue-700 font-medium"
                >
                  Edit Profile Photo
                </button>
              )}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-600">
                  Current Plan
                </span>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  planDetails.color === "purple" 
                    ? "bg-purple-100 text-purple-800"
                    : planDetails.color === "blue"
                    ? "bg-blue-100 text-blue-800"
                    : planDetails.color === "green"
                    ? "bg-green-100 text-green-800"
                    : "bg-slate-100 text-slate-800"
                }`}>
                  {planDetails.name}
                </span>
              </div>
              {user.subscriptionStatus && (
                <p className="text-xs text-slate-500">
                  Status: {user.subscriptionStatus}
                </p>
              )}
            </div>

            <div>
              <button
                onClick={() => setShowUsageDetails(!showUsageDetails)}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-left transition-colors hover:bg-slate-100"
              >
                <span className="text-sm font-medium text-slate-700">
                  Usage This Month
                </span>
                <svg
                  className={`h-5 w-5 text-slate-500 transition-transform ${showUsageDetails ? 'rotate-180' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {showUsageDetails && (
                <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-white p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-600">Tokens Used</span>
                    <span className="text-sm font-semibold text-slate-900">
                      {totalUsed.toLocaleString()} / {planDetails.limit.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full transition-all duration-300 ${
                        usagePercentage >= 100
                          ? "bg-red-500"
                          : usagePercentage >= 80
                          ? "bg-orange-500"
                          : "bg-green-500"
                      }`}
                      style={{ width: `${usagePercentage}%` }}
                    ></div>
                  </div>
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>{user.includedRemaining.toLocaleString()} remaining</span>
                    {user.extraUsedThisMonth > 0 && (
                      <span className="text-orange-600">
                        +{user.extraUsedThisMonth.toLocaleString()} overage
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-lg bg-red-50 p-4 text-sm text-red-800">
                <p className="font-medium">Error</p>
                <p className="mt-1">{error}</p>
              </div>
            )}

            <div className="flex flex-col gap-3 border-t border-slate-200 pt-4">
              {canUpgrade && (
                <button
                  onClick={() => {
                    onClose();
                    onUpgrade();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition-colors hover:bg-blue-700"
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                  </svg>
                  {isPaidPlan ? "Upgrade to Premium" : "Upgrade Plan"}
                </button>
              )}

              <button
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isLoggingOut ? (
                  <>
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700"></div>
                    <span>Logging out...</span>
                  </>
                ) : (
                  <>
                    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                    <span>Logout</span>
                  </>
                )}
              </button>

              <button
                onClick={onClose}
                className="w-full rounded-lg px-4 py-3 font-semibold text-slate-600 transition-colors hover:bg-slate-100"
              >
                Close
              </button>

              {isPaidPlan && (
                <button
                  onClick={() => setShowCancelDialog(true)}
                  className="mt-4 w-full border-t border-slate-200 pt-4 text-center text-sm text-slate-400 transition-colors hover:text-slate-600"
                >
                  Cancel subscription
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="py-8 text-center text-slate-600">
            Failed to load account information
          </div>
        )}
      </div>
      <CancelConfirmDialog
        isOpen={showCancelDialog}
        onConfirm={handleCancelSubscription}
        onCancel={() => setShowCancelDialog(false)}
        isLoading={isCanceling}
      />
    </div>
  );
}
