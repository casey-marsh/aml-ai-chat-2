"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { getAllUsersAction, linkUserAction } from "./actions";

type User = {
  wixMemberId: string;
  email: string | null;
  name: string | null;
  stripeCustomerId: string | null;
  includedUsed: number;
  extraUsed: number;
  includedRemaining: number;
  monthStart: string;
  createdAt: Date;
};

export default function UserLinkingPage() {
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [formData, setFormData] = useState({
    wixMemberId: "",
    email: "",
    name: "",
  });
  const [linkingStatus, setLinkingStatus] = useState<{
    type: "success" | "error" | null;
    message: string;
  }>({ type: null, message: "" });

  // Fetch all users on load
  useEffect(() => {
    fetchUsers();
  }, []);

  async function fetchUsers() {
    try {
      const fetchedUsers = await getAllUsersAction();
      setUsers(fetchedUsers);
    } catch (error) {
      console.error("Error fetching users:", error);
      // If unauthorized, redirect to login
      if (error instanceof Error && error.message.includes("Unauthorized")) {
        router.push("/admin/login");
        return;
      }
      setLinkingStatus({
        type: "error",
        message: error instanceof Error ? error.message : "Failed to fetch users",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLinkingStatus({ type: null, message: "" });

    try {
      const result = await linkUserAction(
        formData.wixMemberId,
        formData.email,
        formData.name || undefined
      );

      setLinkingStatus({
        type: "success",
        message: `Successfully linked ${result.wixMemberId} to Stripe customer ${result.stripeCustomerId}`,
      });
      setFormData({ wixMemberId: "", email: "", name: "" });
      fetchUsers(); // Refresh the list
    } catch (error) {
      // If unauthorized, redirect to login
      if (error instanceof Error && error.message.includes("Unauthorized")) {
        router.push("/admin/login");
        return;
      }
      setLinkingStatus({
        type: "error",
        message: error instanceof Error ? error.message : "Failed to link user",
      });
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-3xl font-bold mb-8">User Linking Admin</h1>

        {/* Link New User Form */}
        <div className="bg-white rounded-lg shadow p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">Link Wix Member to Stripe</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">
                Wix Member ID <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={formData.wixMemberId}
                onChange={(e) =>
                  setFormData({ ...formData, wixMemberId: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-md"
                placeholder="abc123-def456-ghi789"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Email <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                required
                value={formData.email}
                onChange={(e) =>
                  setFormData({ ...formData, email: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-md"
                placeholder="customer@example.com"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Name (Optional)</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-md"
                placeholder="John Doe"
              />
            </div>
            <button
              type="submit"
              className="w-full bg-blue-600 text-white py-2 px-4 rounded-md hover:bg-blue-700"
            >
              Link User to Stripe
            </button>
          </form>

          {linkingStatus.type && (
            <div
              className={`mt-4 p-3 rounded-md ${
                linkingStatus.type === "success"
                  ? "bg-green-50 text-green-800"
                  : "bg-red-50 text-red-800"
              }`}
            >
              {linkingStatus.message}
            </div>
          )}
        </div>

        {/* Existing Users Table */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold mb-4">Linked Users</h2>
          {loading ? (
            <p className="text-gray-500">Loading...</p>
          ) : users.length === 0 ? (
            <p className="text-gray-500">No users linked yet</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Wix Member ID
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Email
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Stripe Customer
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Included Used
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Extra Used
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Remaining
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {users.map((user) => (
                    <tr key={user.wixMemberId}>
                      <td className="px-4 py-3 text-sm font-mono text-gray-900">
                        {user.wixMemberId}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900">
                        {user.email || "-"}
                      </td>
                      <td className="px-4 py-3 text-sm font-mono text-gray-600">
                        {user.stripeCustomerId ? (
                          <span className="text-green-600">{user.stripeCustomerId}</span>
                        ) : (
                          <span className="text-red-600">Not linked</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900">
                        {user.includedUsed}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900">
                        {user.extraUsed > 0 ? (
                          <span className="text-orange-600 font-semibold">
                            {user.extraUsed}
                          </span>
                        ) : (
                          user.extraUsed
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900">
                        {user.includedRemaining}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
