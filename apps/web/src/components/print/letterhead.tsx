/**
 * Printed-form letterhead (owner request 2026-12-08). The paper forms engineers use carry the consultant's logo on one
 * side, the owner's on the other, and the issuing company's contact lines in the footer. Nothing is fixed: every logo
 * and line comes from that company's own profile, and a company without a logo prints its name instead.
 */

export type Letterhead = {
  company_id: string;
  company_label: string | null;
  name_en: string | null;
  name_ar: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  logo: string | null;
};

export type ContractLetterhead = {
  contract_id: string;
  project: { id: string; label: string | null };
  owner: Letterhead;
  consultants: Letterhead[];
  contractor: Letterhead;
};

export function letterheadName(party: Letterhead | null | undefined, locale: "en" | "ar"): string {
  if (!party) return "";
  const preferred = locale === "ar" ? party.name_ar : party.name_en;
  const other = locale === "ar" ? party.name_en : party.name_ar;
  const filled = [preferred, other, party.company_label].find(
    (value) => typeof value === "string" && value.trim() !== "",
  );
  return filled ?? "";
}

function isSafeLogo(logo: string | null): logo is string {
  return typeof logo === "string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo);
}

export function PartyMark({
  party,
  locale,
  align,
}: {
  party: Letterhead | null | undefined;
  locale: "en" | "ar";
  align: "start" | "end";
}) {
  if (!party) return <div className="form-mark" />;
  const name = letterheadName(party, locale);
  return (
    <div className="form-mark" style={{ justifyContent: align === "start" ? "flex-start" : "flex-end" }}>
      {isSafeLogo(party.logo) ? (
        // biome-ignore lint/performance/noImgElement: a data: URL logo printed on paper; next/image adds nothing here.
        <img src={party.logo} alt={name} className="form-mark-logo" />
      ) : (
        <span className="form-mark-name">{name}</span>
      )}
    </div>
  );
}

/** Top band: the consultant (who supervises and signs) on the reading-start side, the owner on the other. */
export function FormLetterheadHeader({
  letterhead,
  locale,
}: {
  letterhead: ContractLetterhead | null;
  locale: "en" | "ar";
}) {
  if (!letterhead) return null;
  const consultant = letterhead.consultants[0] ?? null;
  return (
    <header className="form-letterhead">
      <PartyMark party={consultant ?? letterhead.contractor} locale={locale} align="start" />
      <PartyMark party={letterhead.owner} locale={locale} align="end" />
    </header>
  );
}

/** Footer band: contact lines of the issuing company. */
export function FormLetterheadFooter({ party, locale }: { party: Letterhead | null | undefined; locale: "en" | "ar" }) {
  if (!party) return null;
  const lines = [party.address, party.phone, party.email, party.website].filter(
    (line): line is string => typeof line === "string" && line.trim() !== "",
  );
  return (
    <footer className="form-footer">
      <strong>{letterheadName(party, locale)}</strong>
      {lines.length > 0 ? <span>{lines.join("  ·  ")}</span> : null}
    </footer>
  );
}
