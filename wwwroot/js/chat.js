"use strict";

// ─── Connection params (from sessionStorage) ───────────────────────────────
const username    = sessionStorage.getItem('chat_username');
const initialRoom = sessionStorage.getItem('chat_room') || 'General';

// Guard clause: redirect if someone tries to access chat directly
if (!username) {
    window.location.href = '/Login';
}

// Populate the DOM elements
document.getElementById("userInput").value = username;
document.getElementById("roomName").textContent = initialRoom;
document.getElementById("topbarRoomName").textContent = initialRoom;
document.getElementById("messageInput").placeholder = `Message #${initialRoom} … (Enter to send)`;

let currentRoom  = initialRoom;
let isTyping     = false;
let typingTimer  = null;
const typingUsers = new Set();

// ─── Build hub connection ──────────────────────────────────────────────────
const connection = new signalR.HubConnectionBuilder()
    .withUrl(`/chatHub?user=${encodeURIComponent(username)}&room=${encodeURIComponent(initialRoom)}`)
    .withAutomaticReconnect([0, 2000, 5000, 10000])
    .build();

// ─── Reconnection lifecycle ────────────────────────────────────────────────

connection.onreconnecting(() => {
    setStatus("reconnecting", "Reconnecting…");
    setInputEnabled(false);
    addSystemMessage("Connection lost — attempting to reconnect…");
});

connection.onreconnected(() => {
    setStatus("connected", "Connected");
    setInputEnabled(true);
    addSystemMessage("✓ Reconnected successfully.");
    // Re-join current room after connection recovery
    connection.invoke("JoinRoom", currentRoom).catch(console.error);
});

connection.onclose(() => {
    setStatus("disconnected", "Disconnected");
    setInputEnabled(false);
    addSystemMessage("Disconnected from server. Please refresh to reconnect.");
});

// ─── Server → Client event handlers ───────────────────────────────────────

connection.on("ReceiveMessage", (user, message) => {
    appendMessage(user, message);
});

connection.on("PrivateMessageDelivered", (toUser) => {
    addSystemMessage(`✓ Private message to ${esc(toUser)} delivered.`);
});

connection.on("UpdateUserList", (users) => {
    updateUserList(users);
});

connection.on("UserTyping", (user, typing) => {
    if (typing) {
        typingUsers.add(user);
    } else {
        typingUsers.delete(user);
    }
    renderTypingIndicator();
});

connection.on("RoomJoined", (roomName) => {
    currentRoom = roomName;

    // Update both room name displays
    const roomEl    = document.getElementById("roomName");
    const topbarEl  = document.getElementById("topbarRoomName");
    const inputHint = document.getElementById("messageInput");
    if (roomEl)    roomEl.textContent   = roomName;
    if (topbarEl)  topbarEl.textContent = roomName;
    if (inputHint) inputHint.placeholder = `Message #${roomName} … (Enter to send)`;

    // Clear old messages and signal room entry
    document.getElementById("messagesList").innerHTML = "";
    typingUsers.clear();
    renderTypingIndicator();
    addSystemMessage(`You joined #${esc(roomName)}`);
});

// ─── Start connection ──────────────────────────────────────────────────────

connection.start()
    .then(() => {
        setInputEnabled(true);
        setStatus("connected", "Connected");
    })
    .catch(err => {
        console.error("SignalR start error:", err);
        setStatus("disconnected", "Connection failed — refresh to retry");
    });

// ─── Client → Server: send ────────────────────────────────────────────────

document.getElementById("sendButton").addEventListener("click", sendMessage);

document.getElementById("messageInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

function sendMessage() {
    const toUser  = document.getElementById("ToUser").value;
    const textarea = document.getElementById("messageInput");
    const message  = textarea.value.trim();

    if (!message) return;

    if (toUser) {
        // Private message: only render locally; server sends to recipient
        connection.invoke("SendPrivate", username, toUser, message).catch(console.error);
        appendMessage(username, `→ ${toUser}: ${message}`, "sent-private");
    } else {
        // Broadcast: server echoes to group (including caller)
        connection.invoke("Broadcast", username, message).catch(console.error);
    }

    textarea.value = "";
    textarea.style.height = "auto";
    clearTypingState();
}

// ─── Typing indicator (client → server) ───────────────────────────────────

document.getElementById("messageInput").addEventListener("input", () => {
    // Auto-resize textarea
    const ta = document.getElementById("messageInput");
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 120) + "px";

    // Notify hub
    if (!isTyping) {
        isTyping = true;
        connection.invoke("Typing", true).catch(() => {});
    }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(clearTypingState, 2000);
});

function clearTypingState() {
    if (isTyping) {
        isTyping = false;
        connection.invoke("Typing", false).catch(() => {});
    }
    clearTimeout(typingTimer);
}

// ─── DOM helpers ───────────────────────────────────────────────────────────

/**
 * Appends a message bubble to the feed.
 * @param {string} user    - Sender name, or "System" for system messages.
 * @param {string} message - Message text.
 * @param {string|null} type - "sent-private" for locally-rendered private messages.
 */
function appendMessage(user, message, type = null) {
    const list     = document.getElementById("messagesList");
    const li       = document.createElement("li");
    const isSystem = (user === "System" || user === "ChatHub");
    const isSelf   = (user === username);
    const isPrivate = (type === "sent-private");
    const time     = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    if (isSystem) {
        li.className = "msg msg-system";
        li.innerHTML = `<span class="msg-text">${esc(message)}</span>`;
    } else {
        let cls = "msg ";
        if      (isPrivate) cls += "msg-sent msg-private";
        else if (isSelf)    cls += "msg-sent";
        else                cls += "msg-recv";

        li.className = cls;
        li.innerHTML = `
            ${!isSelf ? `<div class="msg-avatar">${esc(user.charAt(0).toUpperCase())}</div>` : ""}
            <div class="msg-bubble">
                ${!isSelf ? `<span class="msg-sender">${esc(user)}</span>` : ""}
                <span class="msg-text">${esc(message)}</span>
                <span class="msg-time">${time}</span>
            </div>`;
    }

    list.appendChild(li);
    scrollToBottom();
}

function addSystemMessage(text) {
    appendMessage("System", text);
}

/**
 * Refreshes the user list in both the dropdown and the sidebar.
 */
function updateUserList(users) {
    // ── Recipient dropdown ──
    const dropdown = document.getElementById("ToUser");
    const prev     = dropdown.value;
    dropdown.innerHTML = '<option value="">🌐 Everyone in room</option>';
    users.forEach(u => {
        if (u !== username) {
            const opt    = document.createElement("option");
            opt.value    = u;
            opt.textContent = `🔒 ${u}`;
            dropdown.appendChild(opt);
        }
    });
    if (users.includes(prev)) dropdown.value = prev;

    // ── Sidebar list ──
    const ul = document.getElementById("usersList");
    if (ul) {
        ul.innerHTML = "";
        users.forEach(u => {
            const li = document.createElement("li");
            li.className = `user-list-item${u === username ? " is-you" : ""}`;
            li.innerHTML = `
                <span class="user-avatar-sm">${esc(u.charAt(0).toUpperCase())}</span>
                <span class="user-name-text">
                    ${esc(u)}${u === username ? ' <span class="you-badge">you</span>' : ""}
                </span>
                <span class="user-status-dot"></span>`;
            ul.appendChild(li);
        });
    }

    // ── Online counts ──
    const cnt = users.length;
    const el1 = document.getElementById("onlineCount");
    const el2 = document.getElementById("topbarUserCount");
    if (el1) el1.textContent = cnt;
    if (el2) el2.textContent = cnt;
}

function renderTypingIndicator() {
    const indicator = document.getElementById("typingIndicator");
    const text      = document.getElementById("typingText");
    if (!indicator || !text) return;

    if (typingUsers.size === 0) {
        indicator.classList.add("hidden");
        return;
    }

    const names = [...typingUsers].map(esc).join(", ");
    text.textContent = `${names} ${typingUsers.size === 1 ? "is" : "are"} typing`;
    indicator.classList.remove("hidden");
}

function setStatus(state, label) {
    const el  = document.getElementById("connectionStatus");
    const dot = document.getElementById("statusDot");
    const txt = document.getElementById("statusText");
    if (!el) return;

    el.className = `connection-status status-${state}`;
    if (dot) dot.className = `status-dot dot-${state}`;
    if (txt) txt.textContent = label;

    // Auto-hide the "connected" pill after 3 s
    if (state === "connected") {
        setTimeout(() => el.classList.add("status-hidden"), 3000);
    } else {
        el.classList.remove("status-hidden");
    }
}

function setInputEnabled(enabled) {
    document.getElementById("sendButton").disabled = !enabled;
}

function scrollToBottom() {
    const c = document.getElementById("messagesContainer");
    if (c) c.scrollTop = c.scrollHeight;
}

/** Safely escapes user-supplied text to prevent XSS. */
function esc(str) {
    const d = document.createElement("div");
    d.appendChild(document.createTextNode(String(str)));
    return d.innerHTML;
}