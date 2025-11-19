"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type User = {
  id: string;
  email: string;
  displayName: string | null;
  profileImageUrl: string | null;
  plan: string | null;
  subscriptionStatus: string | null;
  includedRemaining: number;
  includedUsedThisMonth: number;
  extraUsedThisMonth: number;
  monthStart: string;
  createdAt: string;
  stripeCustomerId: string | null;
};

type Source = {
  id: string;
  name: string;
  url: string;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

type VectorStoreFile = {
  id: string;
  filename: string;
  vectorStoreId: string;
  status: string;
  createdAt: number;
};

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState<"users" | "sources">("users");
  const [users, setUsers] = useState<User[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [vectorStoreFiles, setVectorStoreFiles] = useState<VectorStoreFile[]>([]);
  const [urlInputs, setUrlInputs] = useState<{ [fileId: string]: string }>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [vectorStoreLoading, setVectorStoreLoading] = useState(false);
  const [vectorStoreError, setVectorStoreError] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState<{ [key: string]: string }>({});
  const [csrfToken, setCsrfToken] = useState<string>("");
  const router = useRouter();

  useEffect(() => {
    fetchUsers();
    fetchSources();
    fetchVectorStoreFiles();
  }, []);

  const fetchUsers = async () => {
    try {
      const res = await fetch("/api/admin/users");
      
      if (res.status === 403) {
        setError("Access denied. Admin only.");
        setLoading(false);
        return;
      }

      if (!res.ok) {
        throw new Error("Failed to fetch users");
      }

      const data = await res.json();
      setUsers(data.users);
      setCsrfToken(data.csrfToken);
      setLoading(false);
      return data.csrfToken;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users");
      setLoading(false);
      return null;
    }
  };

  const makeAdminRequest = async (url: string, options: RequestInit, retryCount = 0): Promise<Response> => {
    const maxRetries = 1;
    
    const res = await fetch(url, options);
    
    if (res.status === 403 && retryCount < maxRetries) {
      console.log("[Admin] CSRF token expired, refreshing...");
      const newToken = await fetchUsers();
      
      if (!newToken) {
        throw new Error("Failed to refresh security token");
      }
      
      const updatedOptions = {
        ...options,
        headers: {
          ...options.headers,
          "X-CSRF-Token": newToken,
        },
      };
      
      return makeAdminRequest(url, updatedOptions, retryCount + 1);
    }
    
    return res;
  };

  const addTokens = async (userId: string) => {
    const tokens = parseInt(tokenInput[userId] || "0");
    
    if (tokens === 0 || isNaN(tokens)) {
      alert("Please enter a valid number of tokens");
      return;
    }

    if (!csrfToken) {
      alert("Security token not loaded. Please refresh the page.");
      return;
    }

    try {
      const res = await makeAdminRequest("/api/admin/add-tokens", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({ userId, tokens }),
      });

      if (!res.ok) {
        throw new Error("Failed to add tokens");
      }

      setTokenInput({ ...tokenInput, [userId]: "" });
      await fetchUsers();
      alert(`Successfully added ${tokens} tokens`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to add tokens");
    }
  };

  const resetMonth = async (userId: string) => {
    if (!csrfToken) {
      alert("Security token not loaded. Please refresh the page.");
      return;
    }

    if (!confirm("Are you sure you want to reset this user's monthly usage?")) {
      return;
    }

    try {
      const res = await makeAdminRequest("/api/admin/reset-month", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({ userId }),
      });

      if (!res.ok) {
        throw new Error("Failed to reset month");
      }

      await fetchUsers();
      alert("Monthly usage reset successfully");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to reset month");
    }
  };

  const fetchSources = async () => {
    try {
      const res = await fetch("/api/admin/sources");
      
      if (res.status === 403) {
        return;
      }

      if (!res.ok) {
        throw new Error("Failed to fetch sources");
      }

      const data = await res.json();
      setSources(data.sources);
      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }
      return data.csrfToken;
    } catch (err) {
      console.error("Failed to load sources:", err);
      return null;
    }
  };

  const fetchVectorStoreFiles = async () => {
    setVectorStoreLoading(true);
    setVectorStoreError(null);
    try {
      const res = await fetch("/api/admin/vector-store-files");
      
      if (res.status === 403) {
        setVectorStoreError("Access denied");
        setVectorStoreLoading(false);
        return;
      }

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to fetch vector store files");
      }

      const data = await res.json();
      setVectorStoreFiles(data.files);
      setVectorStoreLoading(false);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to load vector store files";
      console.error("Failed to load vector store files:", err);
      setVectorStoreError(errorMessage);
      setVectorStoreLoading(false);
    }
  };

  // Compute urlInputs whenever sources or vectorStoreFiles change
  useEffect(() => {
    if (vectorStoreFiles.length > 0) {
      const existingUrls: { [fileId: string]: string } = {};
      vectorStoreFiles.forEach((file: VectorStoreFile) => {
        const matchingSource = sources.find((s: Source) => s.name === file.filename);
        if (matchingSource) {
          existingUrls[file.id] = matchingSource.url;
        }
      });
      setUrlInputs(existingUrls);
    }
  }, [sources, vectorStoreFiles]);

  const saveUrl = async (fileId: string, filename: string, url: string) => {
    if (!url || !url.trim()) {
      alert("Please enter a URL");
      return;
    }

    if (!csrfToken) {
      alert("Security token not loaded. Please refresh the page.");
      return;
    }

    try {
      const existingSource = sources.find((s: Source) => s.name === filename);

      if (existingSource) {
        const res = await makeAdminRequest(`/api/admin/sources/${existingSource.id}`, {
          method: "PUT",
          headers: { 
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify({
            name: filename,
            url: url,
            displayOrder: existingSource.displayOrder,
            isActive: existingSource.isActive,
          }),
        });

        if (!res.ok) {
          throw new Error("Failed to update URL");
        }

        alert("URL updated successfully!");
      } else {
        const res = await makeAdminRequest("/api/admin/sources", {
          method: "POST",
          headers: { 
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify({
            name: filename,
            url: url,
            displayOrder: 0,
            isActive: true,
          }),
        });

        if (!res.ok) {
          throw new Error("Failed to save URL");
        }

        alert("URL saved successfully!");
      }

      await fetchSources();
      await fetchVectorStoreFiles();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save URL");
    }
  };


  if (loading) {
    return (
      <div style={{ 
        minHeight: "100vh", 
        display: "flex", 
        alignItems: "center", 
        justifyContent: "center",
        background: "var(--background)"
      }}>
        <div style={{ color: "var(--foreground)" }}>Loading admin dashboard...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ 
        minHeight: "100vh", 
        display: "flex", 
        alignItems: "center", 
        justifyContent: "center",
        flexDirection: "column",
        gap: "1rem",
        background: "var(--background)"
      }}>
        <div style={{ color: "var(--destructive)", fontSize: "1.25rem", fontWeight: 600 }}>
          {error}
        </div>
        <button
          onClick={() => router.push("/")}
          style={{
            padding: "0.5rem 1rem",
            background: "var(--primary)",
            color: "white",
            border: "none",
            borderRadius: "6px",
            cursor: "pointer",
            fontFamily: "Quicksand, sans-serif"
          }}
        >
          Go to Chat
        </button>
      </div>
    );
  }

  return (
    <div style={{ 
      minHeight: "100vh", 
      background: "var(--background)",
      padding: "2rem"
    }}>
      <div style={{ maxWidth: "1400px", margin: "0 auto" }}>
        <div style={{ 
          marginBottom: "2rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center"
        }}>
          <h1 style={{ 
            fontSize: "2rem", 
            fontWeight: 700,
            color: "var(--foreground)",
            fontFamily: "Quicksand, sans-serif"
          }}>
            Admin Dashboard
          </h1>
          <button
            onClick={() => router.push("/")}
            style={{
              padding: "0.5rem 1rem",
              background: "var(--primary)",
              color: "white",
              border: "none",
              borderRadius: "6px",
              cursor: "pointer",
              fontFamily: "Quicksand, sans-serif"
            }}
          >
            Back to Chat
          </button>
        </div>

        <div style={{ 
          display: "flex", 
          gap: "1rem", 
          marginBottom: "1.5rem",
          borderBottom: "2px solid var(--border)"
        }}>
          <button
            onClick={() => setActiveTab("users")}
            style={{
              padding: "0.75rem 1.5rem",
              background: "transparent",
              color: activeTab === "users" ? "var(--primary)" : "var(--foreground)",
              border: "none",
              borderBottom: activeTab === "users" ? "3px solid var(--primary)" : "3px solid transparent",
              cursor: "pointer",
              fontFamily: "Quicksand, sans-serif",
              fontWeight: 600,
              fontSize: "1rem",
              marginBottom: "-2px",
              transition: "all 0.2s"
            }}
          >
            User Management
          </button>
          <button
            onClick={() => setActiveTab("sources")}
            style={{
              padding: "0.75rem 1.5rem",
              background: "transparent",
              color: activeTab === "sources" ? "var(--primary)" : "var(--foreground)",
              border: "none",
              borderBottom: activeTab === "sources" ? "3px solid var(--primary)" : "3px solid transparent",
              cursor: "pointer",
              fontFamily: "Quicksand, sans-serif",
              fontWeight: 600,
              fontSize: "1rem",
              marginBottom: "-2px",
              transition: "all 0.2s"
            }}
          >
            Official Sources
          </button>
        </div>

        {activeTab === "users" && (
          <>
            <div style={{
              background: "white",
              borderRadius: "8px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
              overflow: "hidden"
            }}>
              <div style={{
                overflowX: "auto"
              }}>
                <table style={{ 
                  width: "100%", 
                  borderCollapse: "collapse",
                  fontFamily: "Quicksand, sans-serif"
                }}>
                  <thead>
                    <tr style={{ 
                      background: "var(--primary)",
                      color: "white"
                    }}>
                      <th style={{ padding: "1rem", textAlign: "left", fontWeight: 600 }}>Email</th>
                      <th style={{ padding: "1rem", textAlign: "left", fontWeight: 600 }}>Name</th>
                      <th style={{ padding: "1rem", textAlign: "left", fontWeight: 600 }}>Plan</th>
                      <th style={{ padding: "1rem", textAlign: "right", fontWeight: 600 }}>Tokens Left</th>
                      <th style={{ padding: "1rem", textAlign: "right", fontWeight: 600 }}>Used</th>
                      <th style={{ padding: "1rem", textAlign: "right", fontWeight: 600 }}>Overage</th>
                      <th style={{ padding: "1rem", textAlign: "left", fontWeight: 600 }}>Month</th>
                      <th style={{ padding: "1rem", textAlign: "left", fontWeight: 600 }}>Status</th>
                      <th style={{ padding: "1rem", textAlign: "left", fontWeight: 600 }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user, index) => (
                      <tr key={user.id} style={{
                        borderBottom: "1px solid var(--border)",
                        background: index % 2 === 0 ? "white" : "#f9fafb"
                      }}>
                        <td style={{ padding: "1rem", fontSize: "0.875rem" }}>
                          {user.email}
                        </td>
                        <td style={{ padding: "1rem", fontSize: "0.875rem" }}>
                          {user.displayName || "-"}
                        </td>
                        <td style={{ padding: "1rem", fontSize: "0.875rem" }}>
                          <span style={{
                            padding: "0.25rem 0.5rem",
                            borderRadius: "4px",
                            background: user.plan ? "var(--primary)" : "#e5e7eb",
                            color: user.plan ? "white" : "#6b7280",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            textTransform: "uppercase"
                          }}>
                            {user.plan || "Free"}
                          </span>
                        </td>
                        <td style={{ 
                          padding: "1rem", 
                          textAlign: "right", 
                          fontSize: "0.875rem",
                          fontWeight: 600,
                          color: user.includedRemaining > 0 ? "#059669" : "#dc2626"
                        }}>
                          {user.includedRemaining.toLocaleString()}
                        </td>
                        <td style={{ padding: "1rem", textAlign: "right", fontSize: "0.875rem" }}>
                          {user.includedUsedThisMonth.toLocaleString()}
                        </td>
                        <td style={{ 
                          padding: "1rem", 
                          textAlign: "right", 
                          fontSize: "0.875rem",
                          color: user.extraUsedThisMonth > 0 ? "#d97706" : "#6b7280"
                        }}>
                          {user.extraUsedThisMonth.toLocaleString()}
                        </td>
                        <td style={{ padding: "1rem", fontSize: "0.875rem" }}>
                          {user.monthStart}
                        </td>
                        <td style={{ padding: "1rem", fontSize: "0.875rem" }}>
                          {user.subscriptionStatus || "-"}
                        </td>
                        <td style={{ padding: "1rem" }}>
                          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                            <div style={{ display: "flex", gap: "0.25rem" }}>
                              <input
                                type="number"
                                placeholder="Tokens"
                                value={tokenInput[user.id] || ""}
                                onChange={(e) => setTokenInput({ ...tokenInput, [user.id]: e.target.value })}
                                style={{
                                  width: "80px",
                                  padding: "0.25rem 0.5rem",
                                  border: "1px solid var(--border)",
                                  borderRadius: "4px",
                                  fontSize: "0.75rem",
                                  fontFamily: "Quicksand, sans-serif"
                                }}
                              />
                              <button
                                onClick={() => addTokens(user.id)}
                                disabled={!csrfToken}
                                style={{
                                  padding: "0.25rem 0.5rem",
                                  background: csrfToken ? "var(--primary)" : "#9ca3af",
                                  color: "white",
                                  border: "none",
                                  borderRadius: "4px",
                                  cursor: csrfToken ? "pointer" : "not-allowed",
                                  fontSize: "0.75rem",
                                  fontFamily: "Quicksand, sans-serif",
                                  whiteSpace: "nowrap",
                                  opacity: csrfToken ? 1 : 0.6
                                }}
                              >
                                Add
                              </button>
                            </div>
                            <button
                              onClick={() => resetMonth(user.id)}
                              disabled={!csrfToken}
                              style={{
                                padding: "0.25rem 0.5rem",
                                background: csrfToken ? "#6b7280" : "#9ca3af",
                                color: "white",
                                border: "none",
                                borderRadius: "4px",
                                cursor: csrfToken ? "pointer" : "not-allowed",
                                fontSize: "0.75rem",
                                fontFamily: "Quicksand, sans-serif",
                                whiteSpace: "nowrap",
                                opacity: csrfToken ? 1 : 0.6
                              }}
                            >
                              Reset Month
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ 
              marginTop: "2rem",
              padding: "1rem",
              background: "#f0f9ff",
              borderRadius: "6px",
              border: "1px solid #bae6fd",
              fontFamily: "Quicksand, sans-serif"
            }}>
              <h3 style={{ 
                fontSize: "1rem", 
                fontWeight: 600, 
                marginBottom: "0.5rem",
                color: "#0369a1"
              }}>
                Admin Actions
              </h3>
              <ul style={{ 
                margin: 0, 
                paddingLeft: "1.5rem",
                fontSize: "0.875rem",
                color: "#075985"
              }}>
                <li>Add tokens: Enter a number and click "Add" to give users additional tokens</li>
                <li>Reset Month: Clears monthly usage counters and sets a new billing month</li>
                <li>Total Users: {users.length}</li>
                <li>Active Subscriptions: {users.filter(u => u.subscriptionStatus === "active").length}</li>
              </ul>
            </div>
          </>
        )}

        {activeTab === "sources" && (
          <>
            <div style={{
              background: "white",
              borderRadius: "8px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
              padding: "1.5rem",
              marginBottom: "1.5rem"
            }}>
              <h2 style={{
                fontSize: "1.25rem",
                fontWeight: 700,
                marginBottom: "0.5rem",
                color: "var(--foreground)",
                fontFamily: "Quicksand, sans-serif"
              }}>
                Official Source Documents
              </h2>
              <p style={{
                fontSize: "0.875rem",
                color: "#6b7280",
                marginBottom: "1rem",
                fontFamily: "Quicksand, sans-serif"
              }}>
                These are the 52 documents pre-loaded in the AI's knowledge base. Add URLs so the AI can properly cite them with hyperlinks.
              </p>

              {vectorStoreLoading && (
                <div style={{
                  padding: "2rem",
                  textAlign: "center",
                  color: "#6b7280",
                  fontFamily: "Quicksand, sans-serif"
                }}>
                  Loading documents from vector store...
                </div>
              )}

              {vectorStoreError && (
                <div style={{
                  padding: "1rem",
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: "6px",
                  color: "#dc2626",
                  fontFamily: "Quicksand, sans-serif",
                  marginBottom: "1rem"
                }}>
                  <strong>Error:</strong> {vectorStoreError}
                </div>
              )}

              {!vectorStoreLoading && !vectorStoreError && vectorStoreFiles.length === 0 && (
                <div style={{
                  padding: "2rem",
                  textAlign: "center",
                  color: "#6b7280",
                  fontFamily: "Quicksand, sans-serif"
                }}>
                  No documents found in vector store.
                </div>
              )}

              {!vectorStoreLoading && !vectorStoreError && vectorStoreFiles.length > 0 && (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ 
                    width: "100%", 
                    borderCollapse: "collapse",
                    fontFamily: "Quicksand, sans-serif"
                  }}>
                    <thead>
                      <tr style={{ 
                        background: "var(--primary)",
                        color: "white"
                      }}>
                        <th style={{ padding: "1rem", textAlign: "left", fontWeight: 600 }}>Document Name</th>
                        <th style={{ padding: "1rem", textAlign: "left", fontWeight: 600 }}>URL (for citations)</th>
                        <th style={{ padding: "1rem", textAlign: "left", fontWeight: 600 }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vectorStoreFiles.map((file, index) => {
                      const existingSource = sources.find((s: Source) => s.name === file.filename);
                      const currentUrl = urlInputs[file.id] || existingSource?.url || "";
                      
                      return (
                        <tr key={file.id} style={{
                          borderBottom: "1px solid var(--border)",
                          background: index % 2 === 0 ? "white" : "#f9fafb"
                        }}>
                          <td style={{ padding: "1rem", fontSize: "0.875rem", fontWeight: 500 }}>
                            {file.filename}
                          </td>
                          <td style={{ padding: "1rem" }}>
                            <input
                              type="url"
                              placeholder="https://..."
                              value={currentUrl}
                              onChange={(e) => setUrlInputs({ ...urlInputs, [file.id]: e.target.value })}
                              style={{
                                width: "100%",
                                padding: "0.5rem",
                                border: "1px solid var(--border)",
                                borderRadius: "4px",
                                fontSize: "0.875rem",
                                fontFamily: "Quicksand, sans-serif"
                              }}
                            />
                          </td>
                          <td style={{ padding: "1rem" }}>
                            <button
                              onClick={() => saveUrl(file.id, file.filename, currentUrl)}
                              disabled={!csrfToken || !currentUrl.trim()}
                              style={{
                                padding: "0.5rem 1rem",
                                background: (csrfToken && currentUrl.trim()) ? "var(--primary)" : "#9ca3af",
                                color: "white",
                                border: "none",
                                borderRadius: "4px",
                                cursor: (csrfToken && currentUrl.trim()) ? "pointer" : "not-allowed",
                                fontSize: "0.875rem",
                                fontFamily: "Quicksand, sans-serif",
                                fontWeight: 600,
                                opacity: (csrfToken && currentUrl.trim()) ? 1 : 0.6
                              }}
                            >
                              Save URL
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              )}
            </div>

            <div style={{ 
              marginTop: "2rem",
              padding: "1rem",
              background: "#f0f9ff",
              borderRadius: "6px",
              border: "1px solid #bae6fd",
              fontFamily: "Quicksand, sans-serif"
            }}>
              <h3 style={{ 
                fontSize: "1rem", 
                fontWeight: 600, 
                marginBottom: "0.5rem",
                color: "#0369a1"
              }}>
                How It Works
              </h3>
              <ul style={{ 
                margin: 0, 
                paddingLeft: "1.5rem",
                fontSize: "0.875rem",
                color: "#075985"
              }}>
                <li>All 52 documents are already loaded in the AI's knowledge base</li>
                <li>Add URLs so the AI can cite documents with proper hyperlinks</li>
                <li>The AI searches all documents but only cites those with URLs saved</li>
                <li>Leave URL blank if you don't want the AI to cite that document</li>
                <li>Total Documents in Knowledge Base: {vectorStoreFiles.length}</li>
                <li>Documents with URLs: {sources.length}</li>
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
