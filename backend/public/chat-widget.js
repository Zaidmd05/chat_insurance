(function () {
  const currentScript = document.currentScript;
  const config = window.InsureBotConfig || {};
  const server = config.server || currentScript?.dataset.server || window.location.origin;
  const path = config.path || currentScript?.dataset.path || "/api/chat";
  const companyKey = config.companyKey || currentScript?.dataset.companyKey;

  if (!companyKey) {
    console.warn("InsureBot: companyKey is required");
    return;
  }

  const sessionKey = `insurebot-session-${companyKey}`;
  let sessionId = localStorage.getItem(sessionKey) || crypto.randomUUID();
  localStorage.setItem(sessionKey, sessionId);

  const style = document.createElement("style");
  style.textContent = `
    .ib-launcher{position:fixed;right:22px;bottom:22px;width:56px;height:56px;border:0;border-radius:18px;background:#0d5c63;color:#fff;box-shadow:0 18px 40px rgba(2,32,38,.28);font:600 22px ui-sans-serif,system-ui;cursor:pointer;z-index:2147483000}
    .ib-panel{position:fixed;right:22px;bottom:90px;width:min(380px,calc(100vw - 28px));height:540px;max-height:calc(100vh - 116px);background:#fbf8f0;border:1px solid #d8d2c3;border-radius:8px;box-shadow:0 24px 60px rgba(22,32,33,.24);display:none;flex-direction:column;overflow:hidden;z-index:2147483000;color:#14272a;font-family:ui-sans-serif,system-ui}
    .ib-panel.ib-open{display:flex}
    .ib-head{padding:14px 16px;background:#0d5c63;color:#fff;display:flex;align-items:center;justify-content:space-between}
    .ib-head strong{font-size:14px;letter-spacing:.02em}
    .ib-close{border:0;background:transparent;color:#fff;font-size:20px;cursor:pointer}
    .ib-log{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:linear-gradient(180deg,#fbf8f0,#eef5f4)}
    .ib-msg{max-width:86%;padding:10px 12px;border-radius:8px;font-size:14px;line-height:1.45;white-space:pre-wrap}
    .ib-user{align-self:flex-end;background:#0d5c63;color:#fff}
    .ib-bot{align-self:flex-start;background:#fff;border:1px solid #ddd6c8}
    .ib-form{display:flex;gap:8px;padding:12px;border-top:1px solid #d8d2c3;background:#fff}
    .ib-input{flex:1;border:1px solid #cfc8ba;border-radius:8px;padding:11px 12px;font-size:14px;outline:none}
    .ib-send{border:0;border-radius:8px;background:#b9472f;color:#fff;font-weight:700;padding:0 14px;cursor:pointer}
  `;

  const launcher = document.createElement("button");
  launcher.className = "ib-launcher";
  launcher.type = "button";
  launcher.textContent = "?";
  launcher.setAttribute("aria-label", "Open insurance chat");

  const panel = document.createElement("section");
  panel.className = "ib-panel";
  panel.innerHTML = `
    <div class="ib-head">
      <strong>Insurance Help</strong>
      <button class="ib-close" type="button" aria-label="Close chat">x</button>
    </div>
    <div class="ib-log"></div>
    <form class="ib-form">
      <input class="ib-input" placeholder="Ask about your policy..." />
      <button class="ib-send" type="submit">Send</button>
    </form>
  `;

  document.head.appendChild(style);
  document.body.append(panel, launcher);

  const log = panel.querySelector(".ib-log");
  const form = panel.querySelector(".ib-form");
  const input = panel.querySelector(".ib-input");

  function addMessage(role, text) {
    const item = document.createElement("div");
    item.className = `ib-msg ${role === "user" ? "ib-user" : "ib-bot"}`;
    item.textContent = text;
    log.appendChild(item);
    log.scrollTop = log.scrollHeight;
    return item;
  }

  launcher.addEventListener("click", () => {
    panel.classList.toggle("ib-open");
    input.focus();
  });

  panel.querySelector(".ib-close").addEventListener("click", () => {
    panel.classList.remove("ib-open");
  });

  addMessage("bot", "Hello. Ask me anything from the uploaded insurance documents.");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message) return;

    input.value = "";
    addMessage("user", message);
    const pending = addMessage("bot", "Checking documents...");

    try {
      const response = await fetch(`${server}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyKey,
          sessionId,
          message,
          visitor: { page: location.href, userAgent: navigator.userAgent },
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Chat failed");
      sessionId = data.sessionId;
      localStorage.setItem(sessionKey, sessionId);
      pending.textContent = data.answer;
    } catch (error) {
      pending.textContent = error.message;
    }
  });
})();
