import nodemailer from "nodemailer";

export function assertEmailConfigured() {
  const missing = [
    "MAIL_HOST",
    "MAIL_PORT",
    "MAIL_USER",
    "MAIL_PASSWORD",
  ].filter((key) => !process.env[key]);
  if (!process.env.PUBLIC_APP_URL && !process.env.NEXTAUTH_URL) {
    missing.push("PUBLIC_APP_URL or NEXTAUTH_URL");
  }
  if (missing.length) {
    throw new Error(`Email delivery is not configured (${missing.join(", ")}).`);
  }
  const port = Number(process.env.MAIL_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("MAIL_PORT must be a valid TCP port.");
  }
  try {
    const url = new URL(process.env.PUBLIC_APP_URL || process.env.NEXTAUTH_URL);
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("URL protocol must be HTTP or HTTPS.");
    }
  } catch {
    throw new Error("PUBLIC_APP_URL or NEXTAUTH_URL must be a valid HTTP(S) URL.");
  }
}

export async function sendEmail({ to, subject, text, html }) {
  assertEmailConfigured();

  const transporter = nodemailer.createTransport({
    host: process.env.MAIL_HOST,
    port: Number(process.env.MAIL_PORT),
    secure: process.env.MAIL_SECURE === "true",
    auth: {
      user: process.env.MAIL_USER,
      pass: process.env.MAIL_PASSWORD,
    },
  });

  await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.MAIL_USER,
    to,
    subject,
    text,
    html,
  });
}

export function accountUrl(path, token) {
  const baseUrl = process.env.PUBLIC_APP_URL || process.env.NEXTAUTH_URL;
  if (!baseUrl) throw new Error("PUBLIC_APP_URL or NEXTAUTH_URL must be configured.");
  const url = new URL(path, baseUrl);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("The account email URL must use HTTP or HTTPS.");
  }
  url.searchParams.set("token", token);
  return url.toString();
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
