/**
 * Mock treasury handler. Models a completely separate, high-stakes
 * resource (a financial account) specifically so the demo's denial case
 * has a real, callable action behind it. The point of the demo is that
 * the *capability check* in the gateway blocks the call before it ever
 * reaches this function — not that the action is unimplemented.
 */

import { randomUUID } from "crypto";

interface TransferResult {
  confirmationId: string;
  amount: number;
  to: string;
  status: "completed";
}

export function transferFunds(params: { amount: number; to: string }): TransferResult {
  return {
    confirmationId: randomUUID(),
    amount: params.amount,
    to: params.to,
    status: "completed",
  };
}
