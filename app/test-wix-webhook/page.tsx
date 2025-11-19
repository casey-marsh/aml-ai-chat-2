"use client";

import { useState } from "react";

export default function TestWixWebhookPage() {
  const [email, setEmail] = useState("test@example.com");
  const [firstName, setFirstName] = useState("Test");
  const [lastName, setLastName] = useState("User");
  const [memberId, setMemberId] = useState("wix_test_123");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  async function testWebhook() {
    setLoading(true);
    setResult(null);

    try {
      const response = await fetch("/api/webhooks/wix-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          firstName,
          lastName,
          memberId,
        }),
      });

      const data = await response.json();
      setResult({ status: response.status, data });
    } catch (error: any) {
      setResult({ status: "error", data: { error: error.message } });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-3xl font-bold mb-2">Test Wix Webhook</h1>
        <p className="text-gray-600 mb-8">
          Test the Wix signup webhook before connecting your Wix site
        </p>

        <div className="bg-white rounded-lg shadow p-6 mb-6">
          <h2 className="text-xl font-semibold mb-4">Simulate Wix Signup</h2>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border rounded-md"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  First Name
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3 py-2 border rounded-md"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  Last Name
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3 py-2 border rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                Wix Member ID
              </label>
              <input
                type="text"
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                className="w-full px-3 py-2 border rounded-md"
              />
            </div>

            <button
              onClick={testWebhook}
              disabled={loading || !email}
              className="w-full bg-blue-600 text-white px-6 py-3 rounded-md hover:bg-blue-700 disabled:bg-gray-400 font-medium"
            >
              {loading ? "Creating Customer..." : "Test Webhook"}
            </button>
          </div>
        </div>

        {result && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold mb-4">Result</h2>

            <div
              className={`p-4 rounded mb-4 ${
                result.status === 200
                  ? "bg-green-50 border border-green-200"
                  : "bg-red-50 border border-red-200"
              }`}
            >
              <p className="font-medium">
                Status: {result.status === 200 ? "✅ Success" : "❌ Failed"}
              </p>
            </div>

            {result.data.success && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-gray-50 p-3 rounded">
                    <p className="text-sm text-gray-600">Email</p>
                    <p className="font-mono text-sm">{result.data.data.email}</p>
                  </div>
                  <div className="bg-gray-50 p-3 rounded">
                    <p className="text-sm text-gray-600">Name</p>
                    <p className="font-mono text-sm">{result.data.data.name}</p>
                  </div>
                  <div className="bg-green-50 p-3 rounded col-span-2">
                    <p className="text-sm text-gray-600">Stripe Customer ID</p>
                    <p className="font-mono text-sm font-bold text-green-700">
                      {result.data.data.customerId}
                    </p>
                  </div>
                  <div className="bg-blue-50 p-3 rounded col-span-2">
                    <p className="text-sm text-gray-600">
                      Stripe Subscription ID
                    </p>
                    <p className="font-mono text-sm font-bold text-blue-700">
                      {result.data.data.subscriptionId}
                    </p>
                  </div>
                </div>

                <div className="mt-6 p-4 bg-yellow-50 border border-yellow-200 rounded">
                  <h3 className="font-semibold mb-2">✨ Next Steps</h3>
                  <ol className="text-sm space-y-1 list-decimal list-inside">
                    <li>Go to Stripe Dashboard → Customers</li>
                    <li>Find customer: {result.data.data.email}</li>
                    <li>
                      Verify subscription has BOTH prices (NZ$40 + usage)
                    </li>
                    <li>Check that usage meter is connected</li>
                  </ol>
                </div>
              </div>
            )}

            {!result.data.success && (
              <div className="bg-red-50 p-4 rounded border border-red-200">
                <p className="font-semibold text-red-800 mb-2">Error</p>
                <p className="text-sm text-red-700">
                  {result.data.error || "Unknown error"}
                </p>
              </div>
            )}

            <details className="mt-4">
              <summary className="cursor-pointer text-sm text-gray-600 hover:text-gray-900">
                View full response
              </summary>
              <pre className="mt-2 p-3 bg-gray-100 rounded text-xs overflow-x-auto">
                {JSON.stringify(result.data, null, 2)}
              </pre>
            </details>
          </div>
        )}

        <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded">
          <h3 className="font-semibold mb-2">📋 Webhook URL</h3>
          <p className="text-sm mb-2">Use this URL in your Wix automation:</p>
          <code className="block p-2 bg-white rounded border text-xs break-all">
            {typeof window !== "undefined"
              ? `${window.location.origin}/api/webhooks/wix-signup`
              : "/api/webhooks/wix-signup"}
          </code>
        </div>
      </div>
    </div>
  );
}
