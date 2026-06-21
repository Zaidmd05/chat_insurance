import React, { useEffect, useState, useTransition } from "react";
import { createRoot } from "react-dom/client";
import { Bot, FileUp, History, KeyRound, LogOut, MessageSquareText, Send, ShieldCheck } from "lucide-react";
import "./styles.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

function App() {
  const [token, setToken] = useState(localStorage.getItem("adminToken") || "");
  const [me, setMe] = useState(null);
  const [chats, setChats] = useState([]);
  const [status, setStatus] = useState("");
  const [testSession, setTestSession] = useState("");
  const [testMessages, setTestMessages] = useState([]);
  const [isPending, startTransition] = useTransition();

  async function api(path, options = {}) {
    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request failed");
    return data;
  }

  async function loadMe() {
    if (!token) return;
    try {
      const data = await api("/api/me");
      setMe(data);
      loadChats();
    } catch {
      localStorage.removeItem("adminToken");
      setToken("");
    }
  }

  async function loadChats() {
    const data = await api("/api/chats");
    setChats(data.chats || []);
  }

  useEffect(() => {
    loadMe();
  }, [token]);

  async function login(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setStatus("Signing in...");
    try {
      const data = await fetch(`${API_URL}/api/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form)),
      }).then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        return body;
      });
      localStorage.setItem("adminToken", data.token);
      setToken(data.token);
      setStatus("");
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function uploadDocument(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setStatus("Uploading and embedding document...");
    try {
      const data = await api("/api/documents", { method: "POST", body: form });
      event.currentTarget.reset();
      setStatus(`Uploaded ${data.uploaded}. Stored ${data.chunks} chunks.`);
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function sendTest(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const message = form.get("message")?.trim();
    if (!message) return;
    event.currentTarget.reset();
    setTestMessages((items) => [...items, { role: "customer", text: message }, { role: "bot", text: "Checking documents..." }]);

    try {
      const data = await fetch(`${API_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyKey: me.company.key, sessionId: testSession || undefined, message }),
      }).then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        return body;
      });

      setTestSession(data.sessionId);
      startTransition(() => {
        setTestMessages((items) => items.map((item, index) => (index === items.length - 1 ? { role: "bot", text: data.answer } : item)));
      });
      loadChats();
    } catch (error) {
      setTestMessages((items) => items.map((item, index) => (index === items.length - 1 ? { role: "bot", text: error.message } : item)));
    }
  }

  function logout() {
    localStorage.removeItem("adminToken");
    setToken("");
    setMe(null);
  }

  if (!token || !me) {
    return (
      <main className="min-h-screen bg-paper text-ink">
        <div className="mx-auto grid min-h-screen max-w-6xl items-center gap-8 px-5 py-8 lg:grid-cols-[1.05fr_.95fr]">
          <section className="space-y-7">
            <div className="inline-flex items-center gap-2 border border-line bg-white px-3 py-2 text-sm font-semibold text-fern">
              <ShieldCheck size={17} /> Insurance RAG Admin
            </div>
            <div>
              <h1 className="max-w-2xl text-4xl font-black leading-tight tracking-normal md:text-6xl">
                Company document chat, ready for any portal.
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-8 text-ink/70">
                Upload policy documents, test answers, and plug the widget into ICICI, Star Health, or any frontend with a company key.
              </p>
            </div>
          </section>

          <form onSubmit={login} className="border border-line bg-white p-6 shadow-[14px_14px_0_#0d5c63]">
            <h2 className="text-2xl font-black">Admin Login</h2>
            <label className="mt-6 block text-sm font-bold">Email</label>
            <input name="email" type="email" required className="field" placeholder="admin@example.com" />
            <label className="mt-4 block text-sm font-bold">Password</label>
            <input name="password" type="password" required className="field" placeholder="password123" />
            <button className="mt-6 flex w-full items-center justify-center gap-2 bg-rust px-4 py-3 font-black text-white">
              <KeyRound size={18} /> Login
            </button>
            {status && <p className="mt-4 text-sm font-semibold text-rust">{status}</p>}
          </form>
        </div>
      </main>
    );
  }

  const snippet = `<script>
  window.InsureBotConfig = {
    server: "${API_URL}",
    path: "/api/chat",
    companyKey: "${me.company.key}"
  };
</script>
<script src="${API_URL}/chat-widget.js"></script>`;

  return (
    <main className="min-h-screen bg-paper text-ink">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4">
          <div>
            <p className="text-xs font-black uppercase tracking-[.2em] text-rust">Insurance Chat Admin</p>
            <h1 className="text-2xl font-black">{me.company.name}</h1>
          </div>
          <button onClick={logout} className="flex items-center gap-2 border border-line px-3 py-2 text-sm font-bold">
            <LogOut size={16} /> Logout
          </button>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-5 px-5 py-5 lg:grid-cols-[360px_1fr]">
        <aside className="space-y-5">
          <section className="panel">
            <div className="section-title"><FileUp size={18} /> Upload Documents</div>
            <form onSubmit={uploadDocument} className="mt-4 space-y-4">
              <input name="document" type="file" accept=".txt,.pdf,.docx" required className="block w-full text-sm" />
              <button className="w-full bg-fern px-4 py-3 font-black text-white">Upload to Vector DB</button>
            </form>
            {status && <p className="mt-4 text-sm font-bold text-rust">{status}</p>}
          </section>

          <section className="panel">
            <div className="section-title"><Bot size={18} /> Portal Key</div>
            <p className="mt-3 break-all bg-paper p-3 font-mono text-sm">{me.company.key}</p>
          </section>

          <section className="panel">
            <div className="section-title"><MessageSquareText size={18} /> Embed Script</div>
            <pre className="mt-3 max-h-64 overflow-auto bg-ink p-4 text-xs leading-5 text-paper">{snippet}</pre>
          </section>
        </aside>

        <section className="grid gap-5 xl:grid-cols-[1fr_420px]">
          <div className="panel min-h-[680px]">
            <div className="section-title"><Send size={18} /> Testing Environment</div>
            <div className="mt-4 flex h-[560px] flex-col border border-line bg-[#f7f1e6]">
              <div className="flex-1 space-y-3 overflow-auto p-4">
                {testMessages.length === 0 && (
                  <p className="text-sm font-semibold text-ink/55">Ask a question after uploading documents.</p>
                )}
                {testMessages.map((item, index) => (
                  <div key={index} className={`chat-bubble ${item.role === "customer" ? "chat-user" : "chat-bot"}`}>
                    {item.text}
                  </div>
                ))}
                {isPending && <p className="text-sm text-ink/50">Updating answer...</p>}
              </div>
              <form onSubmit={sendTest} className="flex gap-2 border-t border-line bg-white p-3">
                <input name="message" className="field m-0" placeholder="Ask about claim, cover, exclusions..." />
                <button className="bg-rust px-4 font-black text-white">Send</button>
              </form>
            </div>
          </div>

          <div className="panel min-h-[680px]">
            <div className="flex items-center justify-between">
              <div className="section-title"><History size={18} /> Customer Chats</div>
              <button onClick={loadChats} className="border border-line px-3 py-2 text-sm font-bold">Refresh</button>
            </div>
            <div className="mt-4 space-y-3">
              {chats.map((chat) => (
                <article key={chat._id} className="border border-line bg-white p-3">
                  <p className="font-mono text-xs text-ink/50">{chat.sessionId}</p>
                  <div className="mt-3 max-h-44 space-y-2 overflow-auto">
                    {chat.messages.slice(-6).map((message, index) => (
                      <p key={index} className="text-sm">
                        <strong>{message.role}:</strong> {message.text}
                      </p>
                    ))}
                  </div>
                </article>
              ))}
              {chats.length === 0 && <p className="text-sm font-semibold text-ink/55">No chats stored yet.</p>}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
