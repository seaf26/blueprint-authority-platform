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
  /** Paper layout (owner request 2026-12-13). Missing or null = the standard layout. */
  logo_position?: LogoPosition | null;
  second_logo?: SecondLogo | null;
};

export type LogoPosition = "left" | "center" | "right";
export type SecondLogo = "none" | "owner" | "consultant" | "contractor";

export type ContractLetterhead = {
  contract_id: string;
  project: { id: string; label: string | null };
  owner: Letterhead;
  consultants: Letterhead[];
  contractor: Letterhead;
  /** The layout chosen by the reader's own company. Older APIs leave it out. */
  viewer?: { company_id: string; logo_position: LogoPosition | null; second_logo: SecondLogo | null };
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
  align: "start" | "center" | "end";
}) {
  if (!party) return <div className="form-mark" />;
  const name = letterheadName(party, locale);
  const justify = { start: "flex-start", center: "center", end: "flex-end" }[align];
  return (
    <div className="form-mark" style={{ justifyContent: justify }}>
      {isSafeLogo(party.logo) ? (
        // biome-ignore lint/performance/noImgElement: a data: URL logo printed on paper; next/image adds nothing here.
        <img src={party.logo} alt={name} className="form-mark-logo" />
      ) : (
        <span className="form-mark-name">{name}</span>
      )}
    </div>
  );
}

export type LetterheadBandParties = { left: Letterhead | null; center: Letterhead | null; right: Letterhead | null };
type Band = LetterheadBandParties;

/**
 * Which logo goes where at the top of the paper (owner request 2026-12-13). The reader's own company may choose where
 * its logo sits (left, centre or right) and whether another party's logo prints on the other side. Without a choice
 * the standard layout stays: the consultant (who supervises and signs) on the left, the owner on the right.
 */
export function letterheadBand(
  letterhead: ContractLetterhead | null,
  layout?: { company_id: string; logo_position: LogoPosition | null; second_logo: SecondLogo | null } | null,
): Band {
  const consultant = letterhead?.consultants[0] ?? null;
  const standard: Band = {
    left: consultant ?? letterhead?.contractor ?? null,
    center: null,
    right: letterhead?.owner ?? null,
  };
  const choice = layout ?? letterhead?.viewer ?? null;
  if (!letterhead || !choice?.logo_position) return standard;
  const parties = [letterhead.owner, ...letterhead.consultants, letterhead.contractor];
  const own = parties.find((party) => party?.company_id === choice.company_id) ?? null;
  if (!own) return standard;
  const pick: Record<SecondLogo, Letterhead | null> = {
    none: null,
    owner: letterhead.owner,
    consultant,
    contractor: letterhead.contractor,
  };
  const picked = choice.second_logo ? pick[choice.second_logo] : null;
  const second = picked && picked.company_id !== own.company_id ? picked : null;
  if (choice.logo_position === "center") return { left: null, center: own, right: null };
  return choice.logo_position === "left"
    ? { left: own, center: null, right: second }
    : { left: second, center: null, right: own };
}

/** One company's own layout on a paper that has no contract (price build-up, award report). */
export function ownBand(company: Letterhead | null, standard: "left" | "right" = "left"): Band {
  const position = company?.logo_position ?? standard;
  if (!company) return { left: null, center: null, right: null };
  return {
    left: position === "left" ? company : null,
    center: position === "center" ? company : null,
    right: position === "right" ? company : null,
  };
}

/** Top band of a printed paper, laid out left to right whatever the language, as on the paper forms. */
export function LetterheadBand({ band, locale }: { band: Band; locale: "en" | "ar" }) {
  if (band.center) {
    return (
      <header className="form-letterhead form-letterhead-center" dir="ltr">
        <PartyMark party={band.center} locale={locale} align="center" />
      </header>
    );
  }
  return (
    <header className="form-letterhead" dir="ltr">
      {band.left ? <PartyMark party={band.left} locale={locale} align="start" /> : <div className="form-mark" />}
      {band.right ? <PartyMark party={band.right} locale={locale} align="end" /> : <div className="form-mark" />}
    </header>
  );
}

/** Top band for a contract paper, following the reader's company layout. */
export function FormLetterheadHeader({
  letterhead,
  locale,
}: {
  letterhead: ContractLetterhead | null;
  locale: "en" | "ar";
}) {
  if (!letterhead) return null;
  return <LetterheadBand band={letterheadBand(letterhead)} locale={locale} />;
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
