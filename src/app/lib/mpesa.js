import { randomBytes } from "node:crypto";

export class DarajaError extends Error {
  constructor(message, uncertain = false) {
    super(message);
    this.name = "DarajaError";
    this.uncertain = uncertain;
  }
}

let tokenCache;

function getConfig() {
  const required = [
    "MPESA_BASE_URL",
    "MPESA_CONSUMER_KEY",
    "MPESA_CONSUMER_SECRET",
    "MPESA_SHORTCODE",
    "MPESA_PASSKEY",
    "MPESA_CALLBACK_URL",
    "MPESA_STK_TRANSACTION_TYPE",
  ];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) {
    throw new DarajaError(`M-Pesa is not configured (${missing.join(", ")}).`);
  }

  let baseUrl;
  let callbackUrl;
  try {
    baseUrl = new URL(process.env.MPESA_BASE_URL);
    callbackUrl = new URL(process.env.MPESA_CALLBACK_URL);
  } catch {
    throw new DarajaError("M-Pesa base and callback URLs must be valid URLs.");
  }
  if (
    baseUrl.protocol !== "https:" ||
    !["sandbox.safaricom.co.ke", "api.safaricom.co.ke"].includes(baseUrl.hostname)
  ) {
    throw new DarajaError("MPESA_BASE_URL must use Safaricom's HTTPS sandbox or production host.");
  }
  if (callbackUrl.protocol !== "https:") {
    throw new DarajaError("MPESA_CALLBACK_URL must use public HTTPS.");
  }

  const transactionType = process.env.MPESA_STK_TRANSACTION_TYPE;
  if (
    !["CustomerPayBillOnline", "CustomerBuyGoodsOnline"].includes(
      transactionType
    )
  ) {
    throw new DarajaError("MPESA_STK_TRANSACTION_TYPE is not supported.");
  }

  const shortcode = process.env.MPESA_SHORTCODE.trim();
  if (!/^\d{5,12}$/.test(shortcode)) {
    throw new DarajaError("MPESA_SHORTCODE must contain 5–12 digits.");
  }

  const tillNumber = process.env.MPESA_TILL_NUMBER?.trim();
  if (
    transactionType === "CustomerBuyGoodsOnline" &&
    (!tillNumber || !/^\d{5,12}$/.test(tillNumber))
  ) {
    throw new DarajaError("MPESA_TILL_NUMBER is required for Buy Goods STK Push.");
  }

  return {
    baseUrl: baseUrl.toString().replace(/\/$/, ""),
    callbackUrl: callbackUrl.toString(),
    consumerKey: process.env.MPESA_CONSUMER_KEY,
    consumerSecret: process.env.MPESA_CONSUMER_SECRET,
    shortcode,
    passkey: process.env.MPESA_PASSKEY,
    transactionType,
    partyB:
      transactionType === "CustomerBuyGoodsOnline" ? tillNumber : shortcode,
  };
}

export function normalizeMpesaPhone(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  let digits = String(value).replace(/[^\d]/g, "");
  if (digits.startsWith("0") && digits.length === 10) {
    digits = `254${digits.slice(1)}`;
  } else if ((digits.startsWith("7") || digits.startsWith("1")) && digits.length === 9) {
    digits = `254${digits}`;
  }
  return /^254[17]\d{8}$/.test(digits) ? digits : null;
}

export function callbackDetailsMatch({
  amount,
  phoneNumber,
  receipt,
  expectedAmount,
  expectedPhoneNumber,
}) {
  return (
    Number.isInteger(amount) &&
    amount === expectedAmount &&
    normalizeMpesaPhone(phoneNumber) === expectedPhoneNumber &&
    typeof receipt === "string" &&
    /^[A-Z0-9]{6,20}$/.test(receipt.trim())
  );
}

export function darajaTimestamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
}

async function fetchJson(url, options, uncertainOnServerError = false) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new DarajaError("Could not reach M-Pesa.", uncertainOnServerError);
  }

  if (!response.ok) {
    throw new DarajaError(
      `M-Pesa returned HTTP ${response.status}.`,
      uncertainOnServerError && response.status >= 500
    );
  }

  try {
    return await response.json();
  } catch {
    throw new DarajaError(
      "M-Pesa returned an unreadable response.",
      uncertainOnServerError
    );
  }
}

async function getAccessToken(config) {
  const now = Date.now();
  if (tokenCache && tokenCache.expiresAt > now + 30000) {
    return tokenCache.value;
  }

  const authorization = Buffer.from(
    `${config.consumerKey}:${config.consumerSecret}`
  ).toString("base64");
  const url = `${config.baseUrl}/oauth/v1/generate?grant_type=client_credentials`;
  const response = await fetchJson(url, {
    method: "GET",
    headers: { Authorization: `Basic ${authorization}` },
  });
  if (
    typeof response.access_token !== "string" ||
    !response.access_token ||
    !Number.isFinite(Number(response.expires_in))
  ) {
    throw new DarajaError("M-Pesa did not return a valid access token.");
  }

  tokenCache = {
    value: response.access_token,
    expiresAt: now + Number(response.expires_in) * 1000,
  };
  return tokenCache.value;
}

function buildPassword(config, timestamp) {
  return Buffer.from(
    `${config.shortcode}${config.passkey}${timestamp}`
  ).toString("base64");
}

export function createPaymentReference() {
  return `LS${randomBytes(5).toString("hex").toUpperCase()}`;
}

export async function initiateStkPush({ phoneNumber, amountKES, paymentReference }) {
  const config = getConfig();
  const phone = normalizeMpesaPhone(phoneNumber);
  if (!phone) throw new DarajaError("The M-Pesa phone number is invalid.");
  if (!Number.isInteger(amountKES) || amountKES < 1) {
    throw new DarajaError("M-Pesa amount must be a positive whole number of KES.");
  }
  if (!/^[A-Z0-9]{6,12}$/.test(paymentReference)) {
    throw new DarajaError("Payment reference is invalid.");
  }

  const timestamp = darajaTimestamp();
  const accessToken = await getAccessToken(config);
  const response = await fetchJson(
    `${config.baseUrl}/mpesa/stkpush/v1/processrequest`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: config.shortcode,
        Password: buildPassword(config, timestamp),
        Timestamp: timestamp,
        TransactionType: config.transactionType,
        Amount: amountKES,
        PartyA: phone,
        PartyB: config.partyB,
        PhoneNumber: phone,
        CallBackURL: config.callbackUrl,
        AccountReference: paymentReference,
        TransactionDesc: "Sokamashinani",
      }),
    },
    true
  );

  if (String(response.ResponseCode) !== "0") {
    throw new DarajaError(
      response.ResponseDescription || "M-Pesa did not accept the STK Push."
    );
  }
  if (!response.MerchantRequestID || !response.CheckoutRequestID) {
    throw new DarajaError(
      "M-Pesa accepted the request but omitted its tracking identifiers.",
      true
    );
  }
  return {
    merchantRequestId: String(response.MerchantRequestID),
    checkoutRequestId: String(response.CheckoutRequestID),
    customerMessage:
      typeof response.CustomerMessage === "string"
        ? response.CustomerMessage.slice(0, 300)
        : "Check your phone to complete the M-Pesa payment.",
  };
}

export async function queryStkPush({ checkoutRequestId }) {
  const config = getConfig();
  if (typeof checkoutRequestId !== "string" || !checkoutRequestId) {
    throw new DarajaError("Checkout request ID is required.");
  }

  const timestamp = darajaTimestamp();
  const accessToken = await getAccessToken(config);
  return fetchJson(
    `${config.baseUrl}/mpesa/stkpushquery/v1/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: config.shortcode,
        Password: buildPassword(config, timestamp),
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
    },
    true
  );
}

export function mapDarajaResultCode(resultCode) {
  if (String(resultCode) === "1032") return "cancelled";
  if (String(resultCode) === "1037") return "expired";
  return "failed";
}
