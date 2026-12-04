/** "50.000000000" -> "50". Other text is returned unchanged. Safe for form inputs. */
export function trimQuantity(value: string): string;
/** "50" or "12.5" -> "50.000000000" / "12.500000000"; other text comes back trimmed so exact-format checks still reject it. */
export function canonicalQuantity(value: string): string;
/** A quantity for display: trailing zeros removed, thousands grouped, Arabic-Indic digits on Arabic screens. */
export function formatQuantity(value: string, locale: "en" | "ar"): string;
