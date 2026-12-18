const nodemailer = require("nodemailer");
const {
  buildTemporaryPasswordEmail,
  buildProblemReportToSupportEmail,
  buildDisputeResolvedEmail,
} = require("./mailTemplates");

let transporter = null;
let warmPromise = null;

function getTransporter() {
  if (transporter) return transporter;

  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    throw new Error("SMTP is not configured. Set SMTP_HOST, SMTP_USER, and SMTP_PASS.");
  }

  // Truehost SMTP is slow to handshake (~3s). Keep a pooled IPv4 connection warm
  // so password emails do not pay the cold-connect cost on every request.
  transporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || "true") === "true",
    auth: { user, pass },
    pool: true,
    maxConnections: 1,
    maxMessages: 100,
    rateDelta: 1000,
    rateLimit: 5,
    family: 4,
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 25000,
  });

  return transporter;
}

/** Open/authenticate SMTP once at boot so the first real send is faster. */
function warmMailer() {
  if (warmPromise) return warmPromise;
  warmPromise = (async () => {
    const started = Date.now();
    try {
      const mailer = getTransporter();
      await mailer.verify();
      console.log(`SMTP ready (${Date.now() - started} ms) via ${process.env.SMTP_HOST}`);
    } catch (error) {
      warmPromise = null;
      console.error(`SMTP warm-up failed: ${error.message}`);
    }
  })();
  return warmPromise;
}

function fromAddress(kind = "noreply") {
  const map = {
    noreply: process.env.MAIL_FROM_NOREPLY,
    support: process.env.MAIL_FROM_SUPPORT,
    notifications: process.env.MAIL_FROM_NOTIFICATIONS,
  };
  const address = map[kind] || process.env.MAIL_FROM_NOREPLY || process.env.SMTP_USER;
  return `"LODIT Logistics" <${address}>`;
}

/**
 * Send an email via configured SMTP.
 * @param {{ to: string, subject: string, text?: string, html?: string, fromKind?: string, attachments?: object[], inReplyTo?: string, references?: string, replyTo?: string }} options
 */
async function sendMail({
  to,
  subject,
  text,
  html,
  fromKind = "noreply",
  attachments,
  inReplyTo,
  references,
  replyTo,
} = {}) {
  await warmMailer();
  const mailer = getTransporter();
  const started = Date.now();
  try {
    const info = await mailer.sendMail({
      from: fromAddress(fromKind),
      to,
      subject,
      text,
      html,
      attachments: attachments || [],
      ...(replyTo ? { replyTo } : {}),
      ...(inReplyTo ? { inReplyTo } : {}),
      ...(references ? { references } : {}),
    });
    console.log(`SMTP sent to ${to} in ${Date.now() - started} ms (${info.messageId || "ok"})`);
    return info;
  } catch (error) {
    console.error(`SMTP send failed in ${Date.now() - started} ms: ${error.message}`);
    throw error;
  }
}

async function sendTemporaryPasswordEmail({ to, fullName, temporaryPassword, role }) {
  const payload = buildTemporaryPasswordEmail({ fullName, temporaryPassword, role });
  return sendMail({
    to,
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
    attachments: payload.attachments,
    fromKind: "noreply",
  });
}

/** Customer problem report → support@ (appears in admin Inbox). */
async function sendProblemReportToSupportEmail(options) {
  const payload = buildProblemReportToSupportEmail(options);
  const supportTo =
    process.env.MAIL_FROM_SUPPORT || payload.supportAddress || "support@loditlogistics.com";
  return sendMail({
    to: supportTo,
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
    attachments: payload.attachments,
    fromKind: "noreply",
    replyTo: options.customerEmail || undefined,
  });
}

/** Admin resolve/reject → customer email from support@. */
async function sendDisputeResolvedEmail({ to, ...options }) {
  const payload = buildDisputeResolvedEmail(options);
  return sendMail({
    to,
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
    attachments: payload.attachments,
    fromKind: "support",
    replyTo: payload.supportAddress,
  });
}

module.exports = {
  sendMail,
  sendTemporaryPasswordEmail,
  sendProblemReportToSupportEmail,
  sendDisputeResolvedEmail,
  getTransporter,
  warmMailer,
};
