"use client";

import { useEffect } from "react";

import { observePaymentHistoryHash } from "./payment-history-hash-navigation.mjs";

export function PaymentHistoryHashResolver() {
  useEffect(() => observePaymentHistoryHash(), []);
  return null;
}
