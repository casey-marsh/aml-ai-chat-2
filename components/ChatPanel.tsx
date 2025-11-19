"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { ErrorOverlay } from "./ErrorOverlay";
import { UpgradeModal } from "./UpgradeModal";
import { LoginModal } from "./LoginModal";
import { AccountModal } from "./AccountModal";
import { TermsModal } from "./TermsModal";
import { Avatar } from "./Avatar";
import {
  MenuIcon,
  UserIcon,
  EditIcon,
  HistoryIcon,
  PlusIcon,
  SendIcon,
  InfoIcon,
  WarningIcon,
  PaperclipIcon,
  CloseIcon,
} from "./Icons";

type Citation = {
  index: number;
  fileId: string;
  fileName: string;
  quote?: string;
};

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  timestamp: number;
};

type Thread = {
  id: string;
  preview: string;
  lastMessageAt: number;
};

type UpgradeInfo = {
  type: "free_tier_limit" | "subscription_required" | "overage_usage";
  message: string;
  used?: number;
  limit?: number;
};

const isBrowser = typeof window !== "undefined";

export function ChatPanel() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [currentThreadId, setCurrentThreadId] = useState<string | undefined>();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isChatLocked, setIsChatLocked] = useState(false);
  const [upgradeInfo, setUpgradeInfo] = useState<UpgradeInfo | null>(null);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [tokenBalance, setTokenBalance] = useState<{
    includedRemaining: number;
    includedUsed: number;
    extraUsed: number;
  } | null>(null);
  const [hasShownOverageNotification, setHasShownOverageNotification] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<{ displayName?: string; email?: string; profileImageUrl?: string } | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isMountedRef = useRef(true);
  const overageTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      if (overageTimerRef.current) {
        clearTimeout(overageTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    checkAuthAndLoadData();
    
    // Check if user just completed Stripe checkout
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('subscribed') === 'true') {
        // Remove the parameter from URL
        window.history.replaceState({}, '', '/');
        // Poll for subscription activation
        pollForSubscriptionActivation();
      }
    }
  }, []);

  const pollForSubscriptionActivation = async () => {
    try {
      // First, immediately verify subscription with Stripe (fallback for when webhooks don't fire)
      const verifyResponse = await fetch('/api/verify-subscription', {
        method: 'POST',
        credentials: 'include',
      });
      
      if (verifyResponse.ok) {
        const verifyData = await verifyResponse.json();
        if (verifyData.hasSubscription) {
          // Subscription found and activated! Refresh the UI
          console.log('[ChatPanel] Subscription verified and activated:', verifyData.plan);
          await checkAuthAndLoadData();
          return;
        }
      }
      
      // If verify didn't work, fall back to polling
      let attempts = 0;
      const maxAttempts = 10; // Poll for up to 10 seconds
      
      const poll = async () => {
        try {
          const response = await fetch('/api/auth/user', {
            credentials: 'include',
          });
          
          if (!response.ok) return;
          
          const data = await response.json();
          if (data.user && data.user.subscriptionStatus === 'active') {
            // Subscription activated! Refresh the UI
            await checkAuthAndLoadData();
            return;
          }
          
          attempts++;
          if (attempts < maxAttempts) {
            // Wait 1 second before trying again
            setTimeout(poll, 1000);
          } else {
            // Timeout - just reload the data anyway
            await checkAuthAndLoadData();
          }
        } catch (error) {
          console.error('[ChatPanel] Error polling for subscription:', error);
          await checkAuthAndLoadData();
        }
      };
      
      poll();
    } catch (error) {
      console.error('[ChatPanel] Error verifying subscription:', error);
      await checkAuthAndLoadData();
    }
  };

  const checkAuthAndLoadData = async () => {
    try {
      const authResponse = await fetch('/api/auth/user', {
        credentials: 'include',
      });

      if (!authResponse.ok) {
        setShowLoginModal(true);
        return;
      }
      
      const authData = await authResponse.json();
      
      if (!authData.user) {
        setShowLoginModal(true);
        return;
      }
      
      // Store user profile for avatar display
      setUserProfile({
        displayName: authData.user.displayName,
        email: authData.user.email,
        profileImageUrl: authData.user.profileImageUrl
      });

      if (!authData.user.termsAccepted) {
        setShowTermsModal(true);
        return;
      }

      await loadThreads();
      await checkTokenBalance();
    } catch (error) {
      console.error('[ChatPanel] Error checking auth:', error);
      setShowLoginModal(true);
    }
  };

  const loadThreads = async () => {
    try {
      const response = await fetch('/api/threads', {
        credentials: 'include',
      });

      if (!response.ok) return;

      const data = await response.json();
      setThreads(data.threads || []);
    } catch (error) {
      console.error('[ChatPanel] Error loading threads:', error);
    }
  };

  const checkTokenBalance = async () => {
    try {
      const response = await fetch('/api/auth/user', {
        credentials: 'include',
      });

      if (!response.ok) return;

      const data = await response.json();
      if (data.user) {
        setTokenBalance({
          includedRemaining: data.user.includedRemaining || 0,
          includedUsed: data.user.includedUsedThisMonth || 0,
          extraUsed: data.user.extraUsedThisMonth || 0,
        });

        // Check if subscription is active OR user has tokens remaining
        if (data.user.subscriptionStatus === 'active' || data.user.includedRemaining > 0) {
          // Unlock chat - user has access
          setIsChatLocked(false);
          // Clear any upgrade prompts (but keep overage notification if it exists)
          if (upgradeInfo && upgradeInfo.type !== 'overage_usage') {
            setUpgradeInfo(null);
          }
        } else if (!data.user.subscriptionStatus || data.user.subscriptionStatus !== 'active') {
          // Free tier user with no tokens remaining
          if (data.user.includedRemaining === 0) {
            setIsChatLocked(true);
            setUpgradeInfo({
              type: "free_tier_limit",
              message: "You've used all your free tokens. Upgrade to continue chatting.",
              used: data.user.includedUsedThisMonth,
              limit: 1000,
            });
          }
        }
      }
    } catch (error) {
      console.error('[ChatPanel] Error checking token balance:', error);
    }
  };

  const loadThread = async (threadId: string) => {
    try {
      if (currentThreadId && currentThreadId !== threadId) {
        const cleanupSuccess = await cleanupVectorStore(currentThreadId);
        if (!cleanupSuccess) {
          console.warn('[ChatPanel] Vector store cleanup failed for previous thread, but proceeding with thread switch');
        }
      }

      const response = await fetch(`/api/threads/${threadId}/messages`, {
        credentials: 'include',
      });

      if (!response.ok) return;

      const data = await response.json();
      setMessages(data.messages || []);
      setCurrentThreadId(threadId);
      setShowSidebar(false);
      setUploadedFiles([]);
    } catch (error) {
      console.error('[ChatPanel] Error loading thread:', error);
    }
  };

  const sendMessage = async () => {
    if (!inputValue.trim() || isLoading || isChatLocked) return;

    const userMessage = inputValue.trim();
    setInputValue("");
    setIsLoading(true);

    let vectorStoreId: string | undefined = undefined;

    try {
      if (uploadedFiles.length > 0) {
        // Show uploading message immediately
        const uploadingMessage: Message = {
          id: `msg_${Date.now()}_uploading`,
          role: "assistant",
          content: `📄 Please wait while your document${uploadedFiles.length > 1 ? 's are' : ' is'} being read by AskAML...`,
          timestamp: Date.now(),
        };
        setMessages(prev => [...prev, uploadingMessage]);

        const formData = new FormData();
        uploadedFiles.forEach(file => {
          formData.append('files', file);
        });

        // Add timeout controller for long uploads
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 120000); // 2 minute timeout

        try {
          const uploadResponse = await fetch('/api/upload-files', {
            method: 'POST',
            credentials: 'include',
            body: formData,
            signal: controller.signal,
          });

          clearTimeout(timeoutId);

          // Remove uploading message
          setMessages(prev => prev.filter(m => m.id !== uploadingMessage.id));

          if (uploadResponse.ok) {
            const uploadData = await uploadResponse.json();
            vectorStoreId = uploadData.vectorStoreId;
            console.log(`[ChatPanel] Files uploaded, vector store: ${vectorStoreId}`);
            
            // Add a system message to inform user files are ready
            const systemMessage: Message = {
              id: `msg_${Date.now()}_system`,
              role: "assistant",
              content: `${uploadData.fileCount} document${uploadData.fileCount > 1 ? 's have' : ' has'} been uploaded successfully! You can now ask questions about ${uploadData.fileCount > 1 ? 'them' : 'it'}.`,
              timestamp: Date.now(),
            };
            setMessages(prev => [...prev, systemMessage]);
          } else {
            console.error('[ChatPanel] File upload failed with status:', uploadResponse.status);
            const errorText = await uploadResponse.text();
            console.error('[ChatPanel] Error details:', errorText);
            
            // Show error to user
            const errorMessage: Message = {
              id: `msg_${Date.now()}_error`,
              role: "assistant",
              content: "Sorry, there was an error uploading your files. Please try again with smaller files or fewer files at once.",
              timestamp: Date.now(),
            };
            setMessages(prev => [...prev, errorMessage]);
          }
        } catch (fetchError: any) {
          clearTimeout(timeoutId);
          
          // Remove uploading message
          setMessages(prev => prev.filter(m => m.id !== uploadingMessage.id));
          
          if (fetchError.name === 'AbortError') {
            console.error('[ChatPanel] Upload timeout');
            const errorMessage: Message = {
              id: `msg_${Date.now()}_error`,
              role: "assistant",
              content: "Upload took too long and timed out. Please try uploading smaller files.",
              timestamp: Date.now(),
            };
            setMessages(prev => [...prev, errorMessage]);
          } else {
            throw fetchError;
          }
        }

        setUploadedFiles([]);
      }
    } catch (error) {
      console.error('[ChatPanel] Error uploading files:', error);
      const errorMessage: Message = {
        id: `msg_${Date.now()}_error`,
        role: "assistant",
        content: "An unexpected error occurred while uploading files. Please try again.",
        timestamp: Date.now(),
      };
      setMessages(prev => [...prev, errorMessage]);
      setUploadedFiles([]);
    }

    const userMessageObj: Message = {
      id: `msg_${Date.now()}_user`,
      role: "user",
      content: userMessage,
      timestamp: Date.now(),
    };
    setMessages(prev => [...prev, userMessageObj]);

    // Create a placeholder for the streaming assistant message
    const assistantMessageId = `msg_${Date.now()}_asst`;
    const assistantMessageObj: Message = {
      id: assistantMessageId,
      role: "assistant",
      content: "",
      timestamp: Date.now(),
    };
    setMessages(prev => [...prev, assistantMessageObj]);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          message: userMessage,
          threadId: currentThreadId,
          vectorStoreId,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        
        if (data.requiresTerms) {
          setShowTermsModal(true);
          setMessages(prev => prev.filter(m => m.id !== userMessageObj.id && m.id !== assistantMessageId));
          return;
        }
        
        if (data.limitReached || data.requiresSubscription) {
          setIsChatLocked(true);
          setUpgradeInfo({
            type: "free_tier_limit",
            message: "You've used all your free tokens. Upgrade to continue chatting.",
          });
          setMessages(prev => prev.filter(m => m.id !== userMessageObj.id && m.id !== assistantMessageId));
          return;
        }

        throw new Error(data.error || 'Failed to send message');
      }

      // Handle streaming response
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      
      if (!reader) {
        throw new Error('Response body is not readable');
      }

      let buffer = '';
      
      while (true) {
        const { done, value } = await reader.read();
        
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        
        // Keep the last incomplete line in the buffer
        buffer = lines.pop() || '';
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const jsonStr = line.slice(6);
            if (jsonStr.trim()) {
              try {
                const data = JSON.parse(jsonStr);
                
                if (data.type === 'threadId') {
                  if (!currentThreadId) {
                    setCurrentThreadId(data.threadId);
                    await loadThreads();
                  }
                } else if (data.type === 'text') {
                  // Append streaming text to the assistant message
                  setMessages(prev => 
                    prev.map(msg => 
                      msg.id === assistantMessageId 
                        ? { ...msg, content: msg.content + data.content }
                        : msg
                    )
                  );
                } else if (data.type === 'done') {
                  // Update message with citations and final metadata
                  setMessages(prev => 
                    prev.map(msg => 
                      msg.id === assistantMessageId 
                        ? { ...msg, citations: data.citations }
                        : msg
                    )
                  );
                  
                  setTokenBalance({
                    includedRemaining: data.includedRemaining,
                    includedUsed: data.includedUsed,
                    extraUsed: data.extraUsed,
                  });

                  if (data.extraUsed > 0 && !hasShownOverageNotification) {
                    setHasShownOverageNotification(true);
                    setUpgradeInfo({
                      type: "overage_usage",
                      message: "You've exceeded your included tokens. Additional usage will be billed at $0.68 per 1,000 tokens.",
                    });
                    
                    // Auto-hide after 10 seconds
                    if (overageTimerRef.current) {
                      clearTimeout(overageTimerRef.current);
                    }
                    overageTimerRef.current = setTimeout(() => {
                      setUpgradeInfo((current) => 
                        current?.type === "overage_usage" ? null : current
                      );
                    }, 10000);
                  }

                  if (data.limitReached && data.requiresSubscription) {
                    setIsChatLocked(true);
                    setUpgradeInfo({
                      type: "free_tier_limit",
                      message: "You've used all your free tokens. Upgrade to continue chatting.",
                    });
                  }
                } else if (data.type === 'error') {
                  throw new Error(data.content || 'An error occurred');
                }
              } catch (parseError) {
                console.error('[ChatPanel] Error parsing SSE data:', parseError);
              }
            }
          }
        }
      }
    } catch (error) {
      console.error('[ChatPanel] Error sending message:', error);
      setMessages(prev => prev.filter(m => m.id !== userMessageObj.id && m.id !== assistantMessageId));
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const cleanupVectorStore = async (threadId: string): Promise<boolean> => {
    try {
      const response = await fetch('/api/cleanup-vector-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ threadId }),
      });
      
      if (!response.ok) {
        const data = await response.json();
        console.error('[ChatPanel] Cleanup failed:', data.error);
        return false;
      }
      
      return true;
    } catch (error) {
      console.error('[ChatPanel] Error cleaning up vector store:', error);
      return false;
    }
  };

  const startNewChat = async () => {
    if (currentThreadId) {
      const cleanupSuccess = await cleanupVectorStore(currentThreadId);
      if (!cleanupSuccess) {
        console.warn('[ChatPanel] Vector store cleanup failed for previous thread, but proceeding with new chat');
      }
    }
    setMessages([]);
    setCurrentThreadId(undefined);
    setIsChatLocked(false);
    setUpgradeInfo(null);
    setShowSidebar(false);
    setUploadedFiles([]);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setUploadedFiles(prev => [...prev, ...files]);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const removeFile = (index: number) => {
    setUploadedFiles(prev => prev.filter((_, i) => i !== index));
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div className="flex h-screen" style={{ background: 'var(--background)', color: 'var(--foreground)' }}>
      {/* Sidebar */}
      <div 
        className={`transition-all duration-300 overflow-hidden ${
          showSidebar ? 'w-64' : 'w-0'
        }`}
        style={{ background: 'var(--surface)', borderRight: showSidebar ? '1px solid var(--border)' : 'none' }}
      >
        <div className="flex flex-col h-full w-64">
          <div className="p-4">
            <button
              onClick={startNewChat}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg font-medium transition-colors"
              style={{ background: 'var(--primary)', color: '#ffffff' }}
              onMouseOver={(e) => e.currentTarget.style.background = 'var(--primary-hover)'}
              onMouseOut={(e) => e.currentTarget.style.background = 'var(--primary)'}
            >
              <PlusIcon className="w-5 h-5" />
              New Chat
            </button>
          </div>
          
          <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-2">
            {threads.map(thread => (
              <button
                key={thread.id}
                onClick={() => loadThread(thread.id)}
                className={`w-full text-left px-3 py-3 rounded-lg transition-colors ${
                  currentThreadId === thread.id ? 'font-medium' : ''
                }`}
                style={{
                  background: currentThreadId === thread.id ? 'var(--surface-hover)' : 'var(--surface)',
                  color: 'var(--foreground)',
                }}
                onMouseOver={(e) => {
                  if (currentThreadId !== thread.id) {
                    e.currentTarget.style.background = 'var(--surface-hover)';
                  }
                }}
                onMouseOut={(e) => {
                  if (currentThreadId !== thread.id) {
                    e.currentTarget.style.background = 'var(--surface)';
                  }
                }}
              >
                <div className="text-sm truncate" style={{ color: 'var(--foreground)' }}>
                  {thread.preview}
                </div>
                <div className="text-xs mt-1" style={{ color: 'var(--foreground)', opacity: 0.6 }}>
                  {new Date(thread.lastMessageAt * 1000).toLocaleDateString()}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main chat area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div 
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
        >
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowSidebar(!showSidebar)}
              className="p-2 rounded-lg transition-colors"
              style={{ background: 'var(--surface)' }}
              onMouseOver={(e) => e.currentTarget.style.background = 'var(--surface-hover)'}
              onMouseOut={(e) => e.currentTarget.style.background = 'var(--surface)'}
            >
              <svg width="20" height="20" fill="none" stroke="#1f2937" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            
            <button
              onClick={() => setShowAccountModal(true)}
              className="p-2 rounded-lg transition-colors"
              style={{ background: 'var(--surface)' }}
              onMouseOver={(e) => e.currentTarget.style.background = 'var(--surface-hover)'}
              onMouseOut={(e) => e.currentTarget.style.background = 'var(--surface)'}
            >
              <svg width="20" height="20" fill="none" stroke="#1f2937" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </button>
          </div>

          <div className="absolute left-1/2 transform -translate-x-1/2">
            <img 
              src="/logo.png" 
              alt="AskAML Logo" 
              className="h-14"
              style={{ maxWidth: '350px' }}
            />
          </div>

          <div className="flex items-center gap-2">
            {userProfile?.email === "casey@seamless-aml.com" && (
              <a
                href="/admin"
                className="px-3 py-1.5 rounded-lg transition-colors text-sm font-medium"
                style={{ 
                  background: 'var(--primary)', 
                  color: 'white',
                  textDecoration: 'none'
                }}
                onMouseOver={(e) => e.currentTarget.style.opacity = '0.9'}
                onMouseOut={(e) => e.currentTarget.style.opacity = '1'}
              >
                Admin
              </a>
            )}
            <button
              onClick={startNewChat}
              className="p-2 rounded-lg transition-colors"
              style={{ background: 'var(--surface)' }}
              onMouseOver={(e) => e.currentTarget.style.background = 'var(--surface-hover)'}
              onMouseOut={(e) => e.currentTarget.style.background = 'var(--surface)'}
            >
              <svg width="20" height="20" fill="none" stroke="#1f2937" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </button>
          </div>
        </div>

        {/* Overage notification */}
        {upgradeInfo && upgradeInfo.type === "overage_usage" && (
          <div 
            className="flex items-start gap-3 px-4 py-3 border-b"
            style={{ 
              background: 'rgba(59, 130, 246, 0.1)', 
              borderColor: 'rgba(59, 130, 246, 0.3)' 
            }}
          >
            <InfoIcon className="w-5 h-5 flex-shrink-0 mt-0.5" style={{ color: 'var(--primary)' }} />
            <div className="flex-1">
              <div className="font-medium" style={{ color: 'var(--foreground)' }}>
                Overage usage
              </div>
              <div className="text-sm mt-1" style={{ color: 'var(--foreground)', opacity: 0.8 }}>
                {upgradeInfo.message}
              </div>
            </div>
            <button
              onClick={() => {
                if (overageTimerRef.current) {
                  clearTimeout(overageTimerRef.current);
                }
                setUpgradeInfo(null);
              }}
              className="flex-shrink-0 p-1 rounded-lg transition-colors hover:bg-white/20"
              aria-label="Close notification"
            >
              <svg
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                style={{ color: 'var(--foreground)', opacity: 0.6 }}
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
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto">
          {messages.length === 0 && (
            <div className="text-center mt-20 px-4">
              <h2 className="text-3xl font-bold mb-3" style={{ color: 'var(--foreground)' }}>
                Start a conversation
              </h2>
              <p style={{ color: 'var(--foreground)', opacity: 0.6 }}>
                Ask me anything about AML/CFT compliance in New Zealand
              </p>
            </div>
          )}

          {messages.map((message, index) => (
            <div key={message.id}>
              {message.role === 'user' ? (
                <div 
                  className="py-6"
                  style={{ background: '#ffffff' }}
                >
                  <div className="max-w-4xl mx-auto px-4">
                    <div className="flex justify-end items-start gap-3">
                      <div className="max-w-[80%]">
                        {message.content}
                      </div>
                      <Avatar 
                        displayName={userProfile?.displayName}
                        email={userProfile?.email}
                        profileImageUrl={userProfile?.profileImageUrl}
                        size="sm"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div 
                  className="py-6"
                  style={{ background: 'var(--surface)' }}
                >
                  <div className="max-w-4xl mx-auto px-4 relative group">
                    {/* Copy button */}
                    {message.content && (
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(message.content);
                          setCopiedMessageId(message.id);
                          setTimeout(() => setCopiedMessageId(null), 2000);
                        }}
                        className="absolute bottom-0 right-4 p-2 rounded-lg transition-opacity opacity-0 group-hover:opacity-100"
                        style={{ 
                          background: 'var(--surface-hover)',
                          border: '1px solid var(--border)'
                        }}
                        title="Copy to clipboard"
                      >
                        {copiedMessageId === message.id ? (
                          <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" style={{ color: 'var(--primary)' }}>
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                        ) : (
                          <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" style={{ color: 'var(--foreground)' }}>
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                        )}
                      </button>
                    )}
                    
                    {/* Show loading dots if message is empty and still loading */}
                    {!message.content && isLoading ? (
                      <div className="flex items-center gap-2">
                        <div className="flex gap-1.5">
                          <div 
                            className="w-2 h-2 rounded-full animate-bounce" 
                            style={{ background: 'var(--foreground)', opacity: 0.6 }}
                          />
                          <div 
                            className="w-2 h-2 rounded-full animate-bounce" 
                            style={{ background: 'var(--foreground)', opacity: 0.6, animationDelay: '0.1s' }}
                          />
                          <div 
                            className="w-2 h-2 rounded-full animate-bounce" 
                            style={{ background: 'var(--foreground)', opacity: 0.6, animationDelay: '0.2s' }}
                          />
                        </div>
                        <span className="text-sm" style={{ color: 'var(--foreground)', opacity: 0.7 }}>
                          askAML is thinking...
                        </span>
                      </div>
                    ) : (
                      <div 
                        className={`prose max-w-none ${message.id.includes('_uploading') ? 'uploading-glow' : ''}`}
                        style={{ color: 'var(--foreground)' }}
                      >
                        <ReactMarkdown>
                          {message.content}
                        </ReactMarkdown>
                      </div>
                    )}
                    
                    {/* Citations */}
                    {message.citations && message.citations.length > 0 && (
                      <div 
                        className="mt-4 pt-4 text-sm"
                        style={{ borderTop: '1px solid var(--border)' }}
                      >
                        <div 
                          className="font-medium mb-2"
                          style={{ color: 'var(--foreground)', opacity: 0.7 }}
                        >
                          Sources:
                        </div>
                        <div className="space-y-1">
                          {message.citations.map((citation) => (
                            <div 
                              key={citation.index}
                              className="flex items-start gap-2"
                              style={{ color: 'var(--foreground)', opacity: 0.8 }}
                            >
                              <span 
                                className="font-mono font-medium"
                                style={{ color: 'var(--primary)' }}
                              >
                                [{citation.index}]
                              </span>
                              <span>{citation.fileName}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
              
              {/* Divider between messages */}
              {index < messages.length - 1 && (
                <div 
                  className="border-b"
                  style={{ borderColor: 'var(--border)' }}
                />
              )}
            </div>
          ))}
          
          <div ref={messagesEndRef} />
        </div>

        {/* Chat locked banner */}
        {isChatLocked && (
          <div 
            className="px-4 py-4 text-center border-t"
            style={{ 
              background: 'rgba(239, 68, 68, 0.1)', 
              borderColor: 'rgba(239, 68, 68, 0.3)' 
            }}
          >
            <div className="flex items-center justify-center gap-2 mb-3">
              <WarningIcon className="w-5 h-5" style={{ color: '#ef4444' }} />
              <p className="font-semibold" style={{ color: '#ef4444' }}>
                Message limit reached
              </p>
            </div>
            <p className="text-sm mb-3" style={{ color: 'var(--foreground)', opacity: 0.9 }}>
              {upgradeInfo?.message || "You've used all your free messages this month. Subscribe to continue chatting."}
            </p>
            <button
              onClick={() => setUpgradeInfo({ type: "free_tier_limit", message: "Upgrade to continue" })}
              className="px-6 py-2.5 rounded-lg font-medium transition-colors"
              style={{ background: '#3b82f6', color: '#ffffff' }}
              onMouseOver={(e) => e.currentTarget.style.background = '#2563eb'}
              onMouseOut={(e) => e.currentTarget.style.background = '#3b82f6'}
            >
              View Subscription Plans
            </button>
          </div>
        )}

        {/* Input */}
        <div 
          className="border-t p-4 relative"
          style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
        >
          <div className="max-w-4xl mx-auto">
            {/* Uploaded files display */}
            {uploadedFiles.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {uploadedFiles.map((file, index) => (
                  <div
                    key={index}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm"
                    style={{
                      background: 'var(--background)',
                      border: '1px solid var(--border)',
                      color: 'var(--foreground)',
                    }}
                  >
                    <PaperclipIcon className="w-4 h-4" />
                    <span className="max-w-[200px] truncate">{file.name}</span>
                    <button
                      onClick={() => removeFile(index)}
                      className="p-0.5 rounded hover:bg-red-100 transition-colors"
                      style={{ color: '#ef4444' }}
                    >
                      <CloseIcon className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            
            <div className="flex gap-3">
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileSelect}
                multiple
                accept=".pdf,.doc,.docx,.txt"
                style={{ display: 'none' }}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading || isChatLocked}
                className="p-3 rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ 
                  background: 'var(--background)',
                  border: '1px solid var(--border)',
                  color: 'var(--foreground)',
                }}
                onMouseOver={(e) => {
                  if (!e.currentTarget.disabled) {
                    e.currentTarget.style.borderColor = 'var(--primary)';
                  }
                }}
                onMouseOut={(e) => e.currentTarget.style.borderColor = 'var(--border)'}
              >
                <PaperclipIcon className="w-5 h-5" />
              </button>
              <textarea
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder={isChatLocked ? "Upgrade to continue chatting..." : "Type your message..."}
                disabled={isLoading || isChatLocked}
                className="flex-1 px-4 py-3 rounded-xl resize-none focus:outline-none focus:ring-2 disabled:opacity-50 transition-all"
                style={{
                  background: 'var(--background)',
                  color: 'var(--foreground)',
                  border: '1px solid var(--border)',
                  borderColor: 'var(--border)',
                }}
                onFocus={(e) => e.currentTarget.style.borderColor = 'var(--primary)'}
                onBlur={(e) => e.currentTarget.style.borderColor = 'var(--border)'}
                rows={1}
              />
              <button
                onClick={sendMessage}
                disabled={isLoading || isChatLocked || !inputValue.trim()}
                className="px-6 py-3 rounded-xl font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                style={{ 
                  background: 'var(--primary)',
                  color: '#ffffff',
                }}
                onMouseOver={(e) => {
                  if (!e.currentTarget.disabled) {
                    e.currentTarget.style.background = 'var(--primary-hover)';
                  }
                }}
                onMouseOut={(e) => e.currentTarget.style.background = 'var(--primary)'}
              >
                <SendIcon className="w-4 h-4" />
                Send
              </button>
            </div>
          </div>
          
          {/* Powered by Seamless */}
          <div className="absolute bottom-2 right-4">
            <a 
              href="https://seamless-aml.com" 
              target="_blank" 
              rel="noopener noreferrer"
              className="flex items-center gap-2 opacity-60 hover:opacity-100 transition-opacity"
            >
              <span className="text-sm" style={{ color: 'var(--foreground)' }}>
                Powered by
              </span>
              <img 
                src="/seamless-logo.png" 
                alt="Seamless" 
                className="h-6"
              />
            </a>
          </div>
        </div>
      </div>

      {/* Modals */}
      {showLoginModal && (
        <LoginModal
          onClose={() => setShowLoginModal(false)}
        />
      )}

      {showAccountModal && (
        <AccountModal
          isOpen={showAccountModal}
          onClose={() => setShowAccountModal(false)}
          onUpgrade={() => {
            setShowAccountModal(false);
            setUpgradeInfo({
              type: "subscription_required",
              message: "Choose a plan to continue",
            });
          }}
          onProfileUpdate={async () => {
            await checkAuthAndLoadData();
          }}
        />
      )}

      {showTermsModal && (
        <TermsModal
          isOpen={showTermsModal}
          onAccept={async () => {
            setShowTermsModal(false);
            await checkAuthAndLoadData();
          }}
        />
      )}

      {upgradeInfo && upgradeInfo.type !== "overage_usage" && (
        <UpgradeModal
          info={upgradeInfo}
          onClose={() => setUpgradeInfo(null)}
          onRetry={async () => {
            setUpgradeInfo(null);
            await checkAuthAndLoadData();
          }}
        />
      )}
    </div>
  );
}
