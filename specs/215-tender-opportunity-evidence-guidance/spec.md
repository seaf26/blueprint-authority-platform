# Tender opportunity evidence guidance

## Goal

Let a Contractor understand the exact qualification document requirements before registering for a published Tender.

## Requirements

- Each opportunity lists the current immutable package's required evidence categories.
- Each category shows the configured accepted media types and whether an expiry date is required.
- Project locale controls the surrounding English or Arabic copy; media types remain readable left-to-right.
- The API rejects the opportunity projection as unavailable when required categories, accepted formats, or expiry settings are incomplete or internally inconsistent.
- The opportunity response contains no bid records, evidence contents, sealed financial data, or prices.

## Verification

- API feature coverage proves a package-specific media type and true/false expiry settings are returned without financial fields.
- BFF parser regression sources reject incomplete or malformed expiry maps.
- Web regression sources cover the bilingual opportunity display and OpenAPI response shape.
- Authenticated browser walkthrough is part of the bulk Tender verification batch.
