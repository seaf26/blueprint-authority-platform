# Active workflow page metadata localization

## Goal

Keep the document title and description aligned with the current dashboard locale for Site inspection details, Contract inspection-response settings/history, and project documents. These active pages already render bilingual content, but their metadata inherited a generic English document title.

## Inputs and authority

- Locale preference: the existing `ba_locale` cookie (`en` or `ar`).
- Project override: current permitted project settings through `projectDashboardLocale`; inaccessible or absent settings fall back to the account locale.
- Text: the existing `dashboardMessages` English/Arabic dictionary.
- Identity and workflow authorization remain enforced by the existing dashboard layout, page, and API paths. Metadata lookup is presentation-only.

## Acceptance criteria

1. Site inspection detail metadata uses localized Inspection request title and description.
2. Inspection-response configuration and breach-history metadata use the corresponding localized workspace title/description.
3. Project document metadata uses localized project-document title/description.
4. Project-configured EN/AR locale takes precedence; otherwise account EN/AR locale is used.
5. Metadata contains no project-authored labels, identifiers, private records, or authorization data.
6. Add deferred regression-source coverage for all four pages and both language strings. Run the web suite only during the coordinated bulk verification.

## Boundaries

- No route, API, permission, or workflow behavior changes.
- Locale resolution is read-only. It does not configure or mutate project settings.
- Full page and metadata behavior remains subject to the bilingual browser walkthrough.
