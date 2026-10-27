# Company subscription foundation

## Goal

Create MySQL-authoritative storage for versioned platform plan terms, a company's subscription period history, and a platform subscription payment ledger kept separate from construction and consultant penalty records.

## Constraints

- Do not seed sample plan prices, limits, entitlements, or provider data.
- Plan terms and payment history are append-only; use a new version or ledger row for corrections.
- Prices and limits remain unvalidated. Store explicit configured values without selecting defaults.
- Do not implement checkout, recurring charges, Paymob callbacks, entitlement enforcement, or access bypasses in this foundation slice.
- MySQL is authoritative.
