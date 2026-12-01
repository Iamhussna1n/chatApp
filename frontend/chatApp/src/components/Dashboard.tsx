import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

interface ChatMessage {
  id: number;
  userEmail: string;
  recipientEmail: string;
  message: string;
  timeStamp: string;
}

function Dashboard() {
  const [recipientInput, setRecipientInput] = useState("");
  const [activeRecipient, setActiveRecipient] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const navigate = useNavigate();

  const userEmail = localStorage.getItem("userEmail") || "";

  const handleUnauthorized = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("userEmail");
    navigate("/login");
  }, [navigate]);

  useEffect(() => {
    const verifyAuth = async () => {
      const token = localStorage.getItem("token");
      if (!token) {
        navigate("/login");
        return;
      }
      try {
        const response = await fetch("/api/auth/dashboard", {
          method: "GET",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
        });
        if (!response.ok) {
          handleUnauthorized();
        }
      } catch (err) {
        console.error(err);
        setError("Unable to reach authentication service");
      }
    };
    verifyAuth();
  }, [handleUnauthorized, navigate]);

  const fetchMessages = useCallback(
    async (recipientEmail: string) => {
      const token = localStorage.getItem("token");
      if (!token || !recipientEmail) return;

      try {
        const response = await fetch("/api/messages/list", {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ recipientEmail }),
        });

        if (response.status === 401) {
          handleUnauthorized();
          return;
        }

        if (response.ok) {
          const data: ChatMessage[] = await response.json();
          setMessages(data);
        } else {
          const data = await response.json().catch(() => ({}));
          setError(data.message || "Failed to load messages");
        }
      } catch (err) {
        console.error(err);
      }
    },
    [handleUnauthorized],
  );

  async function handleSelectRecipient(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setError("");
    setStatus("");

    const candidate = recipientInput.trim().toLowerCase();
    if (!candidate) {
      setError("Enter the recipient email");
      return;
    }
    // Allowlist the shape before it reaches a request URL.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) {
      setError("Enter a valid email address");
      return;
    }

    const token = localStorage.getItem("token");
    if (!token) {
      handleUnauthorized();
      return;
    }

    try {
      const query = new URLSearchParams({ email: candidate });
      const existsResponse = await fetch(
        `/api/auth/users/exists?${query.toString()}`,
        {
          method: "GET",
          headers: {
            authorization: `Bearer ${token}`,
          },
        },
      );

      if (existsResponse.status === 401) {
        handleUnauthorized();
        return;
      }

      const existsData = await existsResponse.json().catch(() => ({}));
      if (!existsResponse.ok || !existsData.exists) {
        setActiveRecipient("");
        setMessages([]);
        setError(`User "${candidate}" does not exist`);
        return;
      }

      setActiveRecipient(candidate);
      await fetchMessages(candidate);
    } catch (err) {
      console.error(err);
      setError("Unable to verify recipient");
    }
  }

  useEffect(() => {
    if (!activeRecipient) return;

    const interval = setInterval(() => {
      fetchMessages(activeRecipient);
    }, 2000);

    return () => clearInterval(interval);
  }, [activeRecipient, fetchMessages]);

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setStatus("");

    if (!activeRecipient) {
      setError("Select a valid recipient first");
      return;
    }

    const trimmed = message.trim();
    if (!trimmed) return;

    const token = localStorage.getItem("token");
    if (!token) {
      handleUnauthorized();
      return;
    }

    setSending(true);
    try {
      const response = await fetch("/api/messages/send", {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          recipientEmail: activeRecipient,
          message: trimmed,
        }),
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      if (response.ok) {
        setMessage("");
        await fetchMessages(activeRecipient);
      } else {
        const data = await response.json().catch(() => ({}));
        setError(data.message || "Failed to send message");
      }
    } catch (err) {
      console.error(err);
      setError("Network error while sending message");
    } finally {
      setSending(false);
    }
  }

  async function handleSendEmail() {
    setError("");
    setStatus("");

    if (!activeRecipient) {
      setError("Select a valid recipient first");
      return;
    }

    const token = localStorage.getItem("token");
    if (!token) {
      handleUnauthorized();
      return;
    }

    setSendingEmail(true);
    try {
      const response = await fetch("/api/messages/email", {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          recipient: activeRecipient,
          context: `You have a notification from ${userEmail}`,
        }),
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        setStatus(`Email sent successfully to ${activeRecipient}`);
      } else {
        setError(data.message || "Failed to send email");
      }
    } catch (err) {
      console.error(err);
      setError("Network error while sending email");
    } finally {
      setSendingEmail(false);
    }
  }

  return (
    <div
      style={{ maxWidth: 640, margin: "32px auto", fontFamily: "sans-serif" }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <h1>ChatApp</h1>
        <div>
          <span style={{ marginRight: 12 }}>{userEmail}</span>
          <button onClick={handleUnauthorized}>Logout</button>
        </div>
      </div>

      <form
        onSubmit={handleSelectRecipient}
        style={{ display: "flex", gap: 8, marginBottom: 16 }}
      >
        <label htmlFor="recepient" style={{ alignSelf: "center" }}>
          Recipient Email:
        </label>
        <input
          type="email"
          id="recepient"
          value={recipientInput}
          onChange={(e) => setRecipientInput(e.target.value)}
          placeholder="user@example.com"
          style={{ flex: 1 }}
        />
        <button type="submit">Open Chat</button>
      </form>

      {error && <p style={{ color: "crimson" }}>{error}</p>}
      {status && <p style={{ color: "green" }}>{status}</p>}

      {activeRecipient && (
        <div
          style={{
            border: "1px solid #ccc",
            padding: 12,
            borderRadius: 6,
            marginBottom: 16,
          }}
        >
          <div style={{ marginBottom: 8, fontWeight: "bold" }}>
            Chatting with {activeRecipient}
          </div>
          <div style={{ maxHeight: 300, overflowY: "auto", marginBottom: 12 }}>
            {messages.length === 0 ? (
              <p style={{ color: "#666" }}>No messages yet.</p>
            ) : (
              messages.map((msg) => (
                <div key={msg.id} style={{ marginBottom: 6 }}>
                  <strong>{msg.userEmail}</strong>: {msg.message}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleSendMessage}
            style={{ display: "flex", gap: 8 }}
          >
            <input
              type="text"
              id="entermsg"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Enter message..."
              style={{ flex: 1 }}
            />
            <button type="submit" disabled={sending}>
              {sending ? "Sending..." : "Send"}
            </button>
            <button
              type="button"
              onClick={handleSendEmail}
              disabled={sendingEmail}
            >
              {sendingEmail ? "Emailing..." : "Send Email"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export default Dashboard;
