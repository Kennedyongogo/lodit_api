const { ImapFlow } = require("imapflow");
const { simpleParser } = require("mailparser");
const MailComposer = require("nodemailer/lib/mail-composer");
const { sendMail } = require("./mailService");

const LIST_CACHE_TTL_MS = 8_000;
const DETAIL_CACHE_TTL_MS = 60_000;

let sharedClient = null;
let connectPromise = null;
let opChain = Promise.resolve();
const folderPathCache = new Map();
const listCache = new Map();
const detailCache = new Map();

function mailboxConfig() {
  const host = process.env.IMAP_HOST || process.env.SMTP_HOST;
  const user = process.env.IMAP_USER || process.env.SMTP_USER;
  const pass = process.env.IMAP_PASS || process.env.SMTP_PASS;
  const port = Number(process.env.IMAP_PORT || 993);
  if (!host || !user || !pass) {
    throw new Error("IMAP is not configured. Set IMAP_* or SMTP_HOST/USER/PASS.");
  }
  return {
    host,
    port,
    secure: String(process.env.IMAP_SECURE || "true") !== "false",
    auth: { user, pass },
    logger: false,
    family: 4,
    // Keep the TCP session alive — Truehost connect is ~2–3s cold.
    socketTimeout: 0,
  };
}

function invalidateMailboxCaches(folderKey) {
  if (folderKey) {
    for (const key of listCache.keys()) {
      if (key.startsWith(`${folderKey}:`)) listCache.delete(key);
    }
    for (const key of detailCache.keys()) {
      if (key.startsWith(`${folderKey}:`)) detailCache.delete(key);
    }
    return;
  }
  listCache.clear();
  detailCache.clear();
}

async function getSharedClient() {
  if (sharedClient?.usable) return sharedClient;
  if (connectPromise) return connectPromise;

  connectPromise = (async () => {
    if (sharedClient) {
      try {
        sharedClient.close();
      } catch {
        /* ignore */
      }
      sharedClient = null;
    }
    const started = Date.now();
    const client = new ImapFlow(mailboxConfig());
    client.on("error", (err) => {
      console.error("IMAP connection error:", err.message);
      sharedClient = null;
      connectPromise = null;
      folderPathCache.clear();
    });
    client.on("close", () => {
      sharedClient = null;
      connectPromise = null;
      folderPathCache.clear();
    });
    await client.connect();
    sharedClient = client;
    console.log(`IMAP ready (${Date.now() - started} ms) via ${process.env.IMAP_HOST || process.env.SMTP_HOST}`);
    return client;
  })();

  try {
    return await connectPromise;
  } finally {
    connectPromise = null;
  }
}

/** Serialize IMAP work — one mailbox lock/operation at a time on the shared client. */
function enqueueImap(fn) {
  const run = opChain.then(fn, fn);
  opChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function withMailbox(path, fn) {
  return enqueueImap(async () => {
    const client = await getSharedClient();
    const lock = await client.getMailboxLock(path);
    try {
      return await fn(client, path);
    } finally {
      try {
        lock.release();
      } catch {
        /* ignore */
      }
    }
  });
}

async function withClient(fn) {
  return enqueueImap(async () => {
    const client = await getSharedClient();
    return fn(client);
  });
}

function warmMailbox() {
  return getSharedClient()
    .then(async (client) => {
      // Resolve Sent path once so first Sent click is fast.
      await resolveFolderPath(client, "sent");
      // Prefetch inbox headers into cache.
      await listMailboxMessages({ folder: "inbox", limit: 40, force: true }).catch(() => {});
    })
    .catch((error) => {
      console.error(`IMAP warm-up failed: ${error.message}`);
    });
}

function normalizeFolder(folder) {
  const key = String(folder || "inbox").trim().toLowerCase();
  if (key === "sent" || key === "sent mail" || key === "sent items") return "sent";
  return "inbox";
}

async function resolveFolderPath(client, folderKey) {
  const key = normalizeFolder(folderKey);
  if (key === "inbox") return "INBOX";
  if (folderPathCache.has(key)) return folderPathCache.get(key);

  const boxes = await client.list();
  const preferred = ["Sent", "Sent Messages", "Sent Items", "INBOX.Sent", "INBOX/Sent"];
  for (const name of preferred) {
    const match = boxes.find((box) => box.path === name || box.path.toLowerCase() === name.toLowerCase());
    if (match) {
      folderPathCache.set(key, match.path);
      return match.path;
    }
  }
  const fuzzy = boxes.find((box) => /sent/i.test(box.path) && !/spam|junk|trash|draft/i.test(box.path));
  if (fuzzy) {
    folderPathCache.set(key, fuzzy.path);
    return fuzzy.path;
  }

  try {
    await client.mailboxCreate("Sent");
    folderPathCache.set(key, "Sent");
    return "Sent";
  } catch {
    folderPathCache.set(key, "INBOX");
    return "INBOX";
  }
}

function addressList(value) {
  if (!value) return [];
  const list = Array.isArray(value) ? value : [value];
  return list
    .map((item) => {
      if (!item) return null;
      if (typeof item === "string") return { name: "", address: item };
      return {
        name: item.name || "",
        address: item.address || item.email || "",
      };
    })
    .filter((item) => item && item.address);
}

function formatAddresses(list) {
  return addressList(list)
    .map((item) => (item.name ? `${item.name} <${item.address}>` : item.address))
    .join(", ");
}

function summarizeText(text, max = 160) {
  const clean = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeHtmlLite(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function mapListMessage(msg, folderKey) {
  const envelope = msg.envelope || {};
  const from = addressList(envelope.from)[0] || { name: "", address: "" };
  const toList = addressList(envelope.to);
  const toPrimary = toList[0] || { name: "", address: "" };
  const isSent = folderKey === "sent";

  return {
    uid: msg.uid,
    seq: msg.seq,
    folder: folderKey,
    subject: envelope.subject || "(No subject)",
    from,
    fromDisplay: isSent
      ? toPrimary.name || toPrimary.address || formatAddresses(envelope.to) || "Unknown"
      : from.name || from.address || "Unknown",
    to: formatAddresses(envelope.to),
    toDisplay: toPrimary.name || toPrimary.address || formatAddresses(envelope.to) || "",
    date: msg.internalDate || envelope.date || null,
    seen: Boolean(msg.flags?.has?.("\\Seen")),
    answered: Boolean(msg.flags?.has?.("\\Answered")),
    direction: isSent ? "sent" : "inbound",
  };
}

async function fetchFolderList(client, folderKey, take) {
  const path = await resolveFolderPath(client, folderKey);
  const lock = await client.getMailboxLock(path);
  try {
    const total = client.mailbox?.exists || 0;
    if (!total) {
      return {
        mailbox: process.env.IMAP_USER || process.env.SMTP_USER,
        folder: folderKey,
        folderPath: path,
        total: 0,
        messages: [],
      };
    }

    const start = Math.max(1, total - take + 1);
    const messages = [];

    for await (const msg of client.fetch(`${start}:*`, {
      uid: true,
      flags: true,
      envelope: true,
      internalDate: true,
    })) {
      messages.push(mapListMessage(msg, folderKey));
    }

    messages.sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      return db - da;
    });

    return {
      mailbox: process.env.IMAP_USER || process.env.SMTP_USER,
      folder: folderKey,
      folderPath: path,
      total,
      messages,
    };
  } finally {
    lock.release();
  }
}

async function listMailboxMessages({ folder = "inbox", limit = 30, force = false } = {}) {
  const folderKey = normalizeFolder(folder);
  const take = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const cacheKey = `${folderKey}:${take}`;
  const cached = listCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.at < LIST_CACHE_TTL_MS) {
    return { ...cached.data, cached: true };
  }

  const data = await enqueueImap(async () => {
    const client = await getSharedClient();
    return fetchFolderList(client, folderKey, take);
  });

  listCache.set(cacheKey, { at: Date.now(), data });
  return { ...data, cached: false };
}

async function getMailboxMessage(uid, { folder = "inbox", markSeen = true } = {}) {
  const folderKey = normalizeFolder(folder);
  const numericUid = Number(uid);
  if (!Number.isFinite(numericUid) || numericUid < 1) {
    const error = new Error("Invalid message id");
    error.status = 400;
    throw error;
  }

  const cacheKey = `${folderKey}:${numericUid}`;
  const cached = detailCache.get(cacheKey);
  if (cached && Date.now() - cached.at < DETAIL_CACHE_TTL_MS) {
    if (markSeen && !cached.data.seen) {
      // Fire-and-forget flag update; return body immediately.
      void enqueueImap(async () => {
        try {
          const client = await getSharedClient();
          const path = await resolveFolderPath(client, folderKey);
          const lock = await client.getMailboxLock(path);
          try {
            await client.messageFlagsAdd({ uid: numericUid }, ["\\Seen"], { uid: true });
          } finally {
            lock.release();
          }
        } catch {
          /* ignore */
        }
      });
    }
    return { ...cached.data, seen: true, cached: true };
  }

  return enqueueImap(async () => {
    const client = await getSharedClient();
    const path = await resolveFolderPath(client, folderKey);
    const lock = await client.getMailboxLock(path);
    try {
      let raw = null;
      let meta = null;

      for await (const msg of client.fetch(
        String(numericUid),
        {
          uid: true,
          flags: true,
          envelope: true,
          internalDate: true,
          source: true,
        },
        { uid: true }
      )) {
        meta = msg;
        raw = msg.source;
      }

      if (!meta || !raw) {
        const error = new Error("Message not found");
        error.status = 404;
        throw error;
      }

      const parsed = await simpleParser(raw);
      const text = parsed.text || stripHtml(parsed.html || "") || "";
      const html = parsed.html || "";

      if (markSeen) {
        try {
          await client.messageFlagsAdd({ uid: numericUid }, ["\\Seen"], { uid: true });
        } catch {
          /* non-fatal */
        }
      }

      const from = addressList(parsed.from?.value || meta.envelope?.from)[0] || {
        name: "",
        address: "",
      };
      const toList = addressList(parsed.to?.value || meta.envelope?.to);
      const toPrimary = toList[0] || { name: "", address: "" };
      const messageId = parsed.messageId || meta.envelope?.messageId || null;
      const references = parsed.references
        ? [].concat(parsed.references).filter(Boolean).join(" ")
        : "";

      const data = {
        uid: meta.uid,
        folder: folderKey,
        folderPath: path,
        subject: parsed.subject || meta.envelope?.subject || "(No subject)",
        from,
        fromDisplay:
          folderKey === "sent"
            ? toPrimary.name || toPrimary.address || formatAddresses(toList) || "Unknown"
            : from.name || from.address || "Unknown",
        to: formatAddresses(toList),
        cc: formatAddresses(parsed.cc?.value || meta.envelope?.cc),
        date: parsed.date || meta.internalDate || null,
        seen: true,
        messageId,
        references,
        text,
        html,
        preview: summarizeText(text),
        direction: folderKey === "sent" ? "sent" : "inbound",
        canReply: folderKey !== "sent",
        attachments: (parsed.attachments || []).map((file) => ({
          filename: file.filename || "attachment",
          contentType: file.contentType || "application/octet-stream",
          size: file.size || 0,
        })),
      };

      detailCache.set(cacheKey, { at: Date.now(), data });
      return data;
    } finally {
      lock.release();
    }
  });
}

function replySubject(subject) {
  const raw = String(subject || "(No subject)").trim();
  return /^re:/i.test(raw) ? raw : `Re: ${raw}`;
}

async function appendSentCopy({
  from,
  to,
  subject,
  text,
  html,
  messageId,
  inReplyTo,
  references,
}) {
  const raw = await new MailComposer({
    from,
    to,
    subject,
    text,
    html,
    messageId,
    inReplyTo,
    references,
    date: new Date(),
  })
    .compile()
    .build();

  return withClient(async (client) => {
    const sentPath = await resolveFolderPath(client, "sent");
    const result = await client.append(sentPath, raw, ["\\Seen"]);
    invalidateMailboxCaches("sent");
    return {
      folder: "sent",
      folderPath: sentPath,
      uid: result?.uid || null,
    };
  });
}

/**
 * Reply to an inbox message from support@ (SMTP), then store a copy in Sent.
 */
async function replyToInboxMessage(uid, { body, html } = {}) {
  const text = String(body || "").trim();
  if (!text) {
    const error = new Error("Reply message is required");
    error.status = 400;
    throw error;
  }

  const original = await getMailboxMessage(uid, { folder: "inbox", markSeen: true });
  const to = original.from?.address;
  if (!to) {
    const error = new Error("Original sender address is missing");
    error.status = 400;
    throw error;
  }

  const supportAddress = process.env.MAIL_FROM_SUPPORT || "support@loditlogistics.com";
  const fromHeader = `"LODIT Logistics" <${supportAddress}>`;
  const quoted = original.text || stripHtml(original.html || "") || "";
  const quotedBlock = quoted
    ? `\n\n---\nOn ${original.date ? new Date(original.date).toUTCString() : "an earlier date"}, ${
        original.fromDisplay || to
      } wrote:\n${quoted
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n")}`
    : "";

  const fullText = `${text}${quotedBlock}`;
  const safeHtmlBody = text
    .split("\n")
    .map((line) => escapeHtmlLite(line) || "&nbsp;")
    .join("<br/>");
  const fullHtml =
    html ||
    `<div style="font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.55;color:#0B1F3A">${safeHtmlBody}</div>`;

  const references = [original.references, original.messageId].filter(Boolean).join(" ").trim();
  const subject = replySubject(original.subject);

  const info = await sendMail({
    to,
    subject,
    text: fullText,
    html: fullHtml,
    fromKind: "support",
    replyTo: supportAddress,
    inReplyTo: original.messageId || undefined,
    references: references || undefined,
  });

  let sentCopy = null;
  try {
    sentCopy = await appendSentCopy({
      from: fromHeader,
      to,
      subject,
      text: fullText,
      html: fullHtml,
      messageId: info.messageId || undefined,
      inReplyTo: original.messageId || undefined,
      references: references || undefined,
    });
  } catch (appendError) {
    console.error("Could not save reply to Sent folder:", appendError.message);
  }

  try {
    await withMailbox("INBOX", async (client) => {
      await client.messageFlagsAdd({ uid: Number(uid) }, ["\\Answered"], { uid: true });
    });
    invalidateMailboxCaches("inbox");
  } catch {
    /* non-fatal */
  }

  return {
    to,
    from: supportAddress,
    subject,
    messageId: info.messageId || null,
    originalUid: original.uid,
    sent: sentCopy,
  };
}

const listInboxMessages = (opts) => listMailboxMessages({ ...opts, folder: "inbox" });
const getInboxMessage = (uid, opts) => getMailboxMessage(uid, { ...opts, folder: "inbox" });

module.exports = {
  listMailboxMessages,
  getMailboxMessage,
  listInboxMessages,
  getInboxMessage,
  replyToInboxMessage,
  mailboxConfig,
  warmMailbox,
  invalidateMailboxCaches,
};
