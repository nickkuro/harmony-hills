import { env } from "./config.js";

/**
 * Fleeca banking (banking.gta.world) Merchant API v2.
 *
 * Only the outbound side is used: `POST /api/v2/transfers` sends a whole
 * payroll in one call and reports per-recipient success or failure, which is
 * what lets a run mark people paid automatically instead of by hand.
 *
 * Entirely optional. Without FLEECA_API_KEY the bot stays on the CSV workflow
 * and nothing here is reached.
 */

const BASE_URL = "https://banking.gta.world/api/v2";
const TIMEOUT_MS = 30_000;

export function isFleecaConfigured(): boolean {
  return env.fleecaApiKey !== null;
}

export interface TransferRecipient {
  routing: string;
  amount: number;
  description?: string;
}

export interface TransferResult {
  routing: string;
  status: "success" | "failed";
  transferId: string | null;
  recipientName: string | null;
  description: string | null;
}

export type FleecaResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<FleecaResult<T>> {
  const key = env.fleecaApiKey;
  if (!key) return { ok: false, error: "No Fleeca API key is configured." };

  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (response.status === 401) {
      return { ok: false, error: "Fleeca rejected the API key (401)." };
    }
    if (response.status === 429) {
      return {
        ok: false,
        error: "Fleeca rate limit hit (10 requests per minute). Try again shortly.",
      };
    }

    const text = await response.text();
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      return {
        ok: false,
        error: `Fleeca returned a non-JSON response (HTTP ${response.status}).`,
      };
    }

    if (!response.ok) {
      const message =
        typeof payload === "object" && payload !== null && "message" in payload
          ? String((payload as { message: unknown }).message)
          : `HTTP ${response.status}`;
      return { ok: false, error: `Fleeca error: ${message}` };
    }

    return { ok: true, data: payload as T };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === "TimeoutError"
        ? "the request timed out"
        : error instanceof Error
          ? error.message
          : "unknown error";
    return { ok: false, error: `Couldn't reach Fleeca: ${reason}.` };
  }
}

export interface BalanceInfo {
  accountName: string;
  routingNumber: string;
  balance: number;
}

export async function getBalance(): Promise<FleecaResult<BalanceInfo>> {
  const result = await request<{
    success: boolean;
    data: { account_name: string; routing_number: string; balance: number };
  }>("/balance");

  if (!result.ok) return result;

  return {
    ok: true,
    data: {
      accountName: result.data.data.account_name,
      routingNumber: result.data.data.routing_number,
      balance: result.data.data.balance,
    },
  };
}

export interface FleecaPayment {
  paymentId: string;
  amount: number;
  description: string | null;
  status: string;
  mode: string;
  payerRouting: string | null;
  payerName: string | null;
  /** Epoch ms, or null if it hasn't been paid. */
  paidAt: number | null;
}

/**
 * Lists payments taken through the merchant gateway, newest first.
 *
 * These are payments made against a payment link — Fleeca exposes no endpoint
 * for arbitrary incoming bank transfers, so money sent straight to the routing
 * number is invisible here.
 */
export async function listPayments(): Promise<FleecaResult<FleecaPayment[]>> {
  const result = await request<{
    success?: boolean;
    data?: {
      payment_id?: string;
      amount?: number | string;
      description?: string | null;
      status?: string;
      mode?: string;
      payer_routing?: string | null;
      payer_name?: string | null;
      paid_at?: string | null;
    }[];
  }>("/payments");

  if (!result.ok) return result;

  const rows = Array.isArray(result.data.data) ? result.data.data : [];

  return {
    ok: true,
    data: rows
      .filter((row): row is typeof row & { payment_id: string } =>
        typeof row.payment_id === "string",
      )
      .map((row) => {
        const paid = row.paid_at ? Date.parse(row.paid_at) : NaN;
        return {
          paymentId: row.payment_id,
          amount: Number(row.amount ?? 0),
          description: row.description ?? null,
          status: String(row.status ?? "unknown"),
          mode: String(row.mode ?? "unknown"),
          payerRouting: row.payer_routing ?? null,
          payerName: row.payer_name ?? null,
          paidAt: Number.isNaN(paid) ? null : paid,
        };
      }),
  };
}

export interface CreatedPaymentLink {
  paymentId: string;
  paymentLink: string;
}

/**
 * Creates a hosted checkout link. `live` false uses sandbox mode, which
 * completes instantly without moving money — the only safe way to test this.
 */
export async function createPaymentLink(
  amount: number,
  description: string,
  live: boolean,
): Promise<FleecaResult<CreatedPaymentLink>> {
  const result = await request<{
    success?: boolean;
    payment_id?: string;
    payment_link?: string;
  }>("/payment", {
    method: "POST",
    body: JSON.stringify({
      amount,
      mode: live ? 1 : 0,
      description: description.slice(0, 255),
    }),
  });

  if (!result.ok) return result;

  if (!result.data.payment_id || !result.data.payment_link) {
    return { ok: false, error: "Fleeca didn't return a payment link." };
  }

  return {
    ok: true,
    data: {
      paymentId: result.data.payment_id,
      paymentLink: result.data.payment_link,
    },
  };
}

/**
 * Sends every recipient in one call.
 *
 * Fleeca processes them sequentially and a failure on one does not cancel the
 * rest, so the response has to be read per recipient rather than treated as
 * all-or-nothing.
 */
export async function sendTransfers(
  recipients: TransferRecipient[],
): Promise<FleecaResult<{ newBalance: number | null; results: TransferResult[] }>> {
  if (recipients.length === 0) {
    return { ok: true, data: { newBalance: null, results: [] } };
  }

  const result = await request<{
    new_balance?: string | number;
    data?: {
      transfer_id?: number | string;
      routing?: string;
      recipient_name?: string | null;
      status?: string;
      description?: string | null;
    }[];
  }>("/transfers", {
    method: "POST",
    body: JSON.stringify({ recipients }),
  });

  if (!result.ok) return result;

  const rows = Array.isArray(result.data.data) ? result.data.data : [];

  return {
    ok: true,
    data: {
      newBalance:
        result.data.new_balance === undefined
          ? null
          : Number(result.data.new_balance),
      results: rows.map((row) => ({
        routing: String(row.routing ?? ""),
        status: row.status === "success" ? "success" : "failed",
        transferId:
          row.transfer_id === undefined ? null : String(row.transfer_id),
        recipientName: row.recipient_name ?? null,
        description: row.description ?? null,
      })),
    },
  };
}
