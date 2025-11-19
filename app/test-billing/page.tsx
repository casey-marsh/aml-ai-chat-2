"use client";

import { useState } from "react";

export default function TestBillingPage() {
  const [userId, setUserId] = useState("test-user-123");
  const [stripeCustomerId, setStripeCustomerId] = useState("");
  const [numRequests, setNumRequests] = useState(105);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [usageData, setUsageData] = useState<any>(null);

  async function linkCustomer() {
    setLoading(true);
    setStatus("Linking Stripe customer...");

    try {
      const response = await fetch("/api/test/link-customer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, stripeCustomerId }),
      });

      const data = await response.json();

      if (data.success) {
        setStatus(`✅ Customer linked successfully!`);
      } else {
        setStatus(`❌ Error: ${data.error}`);
      }
    } catch (error) {
      setStatus(`❌ Error: ${error}`);
    } finally {
      setLoading(false);
    }
  }

  async function simulateRequests() {
    setLoading(true);
    setStatus(`Simulating ${numRequests} requests...`);
    setUsageData(null);

    try {
      const response = await fetch("/api/test/simulate-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, numRequests }),
      });

      const data = await response.json();

      if (data.success) {
        setUsageData(data.usage);
        setStatus(`✅ Simulation complete!`);
      } else {
        setStatus(`❌ Error: ${data.error}`);
      }
    } catch (error) {
      setStatus(`❌ Error: ${error}`);
    } finally {
      setLoading(false);
    }
  }

  async function checkUsage() {
    setLoading(true);
    setStatus("Fetching current usage...");

    try {
      const response = await fetch(`/api/usage/${userId}`);
      const data = await response.json();

      if (response.ok) {
        setUsageData(data);
        setStatus(`✅ Usage data retrieved`);
      } else {
        setStatus(`❌ Error: ${data.error}`);
      }
    } catch (error) {
      setStatus(`❌ Error: ${error}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-3xl font-bold mb-2">Billing Test Dashboard</h1>
        <p className="text-gray-600 mb-8">
          Test the hybrid billing system with Stripe metered usage
        </p>

        {/* Step 1: Link Customer */}
        <div className="bg-white rounded-lg shadow p-6 mb-6">
          <h2 className="text-xl font-semibold mb-4">
            Step 1: Link Stripe Customer
          </h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">
                User ID
              </label>
              <input
                type="text"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="w-full px-3 py-2 border rounded-md"
                placeholder="test-user-123"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Stripe Customer ID
              </label>
              <input
                type="text"
                value={stripeCustomerId}
                onChange={(e) => setStripeCustomerId(e.target.value)}
                className="w-full px-3 py-2 border rounded-md"
                placeholder="cus_ABC123xyz"
              />
              <p className="text-xs text-gray-500 mt-1">
                Find this in Stripe Dashboard → Customers
              </p>
            </div>
            <button
              onClick={linkCustomer}
              disabled={loading || !stripeCustomerId}
              className="bg-blue-600 text-white px-6 py-2 rounded-md hover:bg-blue-700 disabled:bg-gray-400"
            >
              Link Customer
            </button>
          </div>
        </div>

        {/* Step 2: Simulate Requests */}
        <div className="bg-white rounded-lg shadow p-6 mb-6">
          <h2 className="text-xl font-semibold mb-4">
            Step 2: Simulate Requests
          </h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">
                Number of Requests
              </label>
              <input
                type="number"
                value={numRequests}
                onChange={(e) => setNumRequests(Number(e.target.value))}
                className="w-full px-3 py-2 border rounded-md"
                min="1"
                max="200"
              />
              <p className="text-xs text-gray-500 mt-1">
                First 100 are included, rest are billed at NZ$0.50 each
              </p>
            </div>
            <button
              onClick={simulateRequests}
              disabled={loading}
              className="bg-green-600 text-white px-6 py-2 rounded-md hover:bg-green-700 disabled:bg-gray-400"
            >
              Simulate {numRequests} Requests
            </button>
          </div>
        </div>

        {/* Step 3: Check Usage */}
        <div className="bg-white rounded-lg shadow p-6 mb-6">
          <h2 className="text-xl font-semibold mb-4">
            Step 3: Check Current Usage
          </h2>
          <button
            onClick={checkUsage}
            disabled={loading}
            className="bg-purple-600 text-white px-6 py-2 rounded-md hover:bg-purple-700 disabled:bg-gray-400"
          >
            Refresh Usage Data
          </button>
        </div>

        {/* Status */}
        {status && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
            <p className="text-sm">{status}</p>
          </div>
        )}

        {/* Usage Results */}
        {usageData && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold mb-4">Usage Summary</h2>
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-gray-50 p-4 rounded">
                <p className="text-sm text-gray-600">Month</p>
                <p className="text-2xl font-bold">{usageData.month}</p>
              </div>
              <div className="bg-gray-50 p-4 rounded">
                <p className="text-sm text-gray-600">Total Requests</p>
                <p className="text-2xl font-bold">{usageData.totalRequests}</p>
              </div>
              <div className="bg-green-50 p-4 rounded">
                <p className="text-sm text-gray-600">Included Used</p>
                <p className="text-2xl font-bold text-green-700">
                  {usageData.includedUsed}
                </p>
              </div>
              <div className="bg-blue-50 p-4 rounded">
                <p className="text-sm text-gray-600">Included Remaining</p>
                <p className="text-2xl font-bold text-blue-700">
                  {usageData.includedRemaining}
                </p>
              </div>
              <div className="bg-orange-50 p-4 rounded">
                <p className="text-sm text-gray-600">Extra Used (Billed)</p>
                <p className="text-2xl font-bold text-orange-700">
                  {usageData.extraUsed}
                </p>
              </div>
              <div className="bg-purple-50 p-4 rounded">
                <p className="text-sm text-gray-600">Expected Charge</p>
                <p className="text-2xl font-bold text-purple-700">
                  NZ${(usageData.extraUsed * 0.5).toFixed(2)}
                </p>
              </div>
            </div>

            <div className="mt-6 p-4 bg-yellow-50 border border-yellow-200 rounded">
              <h3 className="font-semibold mb-2">
                ✨ Next: Check Stripe Dashboard
              </h3>
              <ol className="text-sm space-y-1 list-decimal list-inside">
                <li>Go to Stripe Dashboard → Billing → Meters</li>
                <li>
                  Click on <strong>extra_queries</strong> meter
                </li>
                <li>
                  You should see {usageData.extraUsed} usage events reported
                </li>
                <li>
                  Check Customers → Your customer → Upcoming invoice for the
                  charge
                </li>
              </ol>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
