/**
 * Spec 348 phase 5: hands a pin over from the drawing viewer to the NCR or RFI form on the Site page. Kept in this
 * tab's session storage only, for 30 minutes, and taken once.
 */

export type MarkupHandoff = {
  kind: "ncr" | "rfi";
  contractId: string;
  shopDrawingId: string;
  fileVersionId: string;
  markupId: string;
  drawingLabel: string;
  page: number;
  pinNumber: number;
  pinText: string | null;
  discipline: string;
  /** JPEG of the marked area as a data URL. */
  picture: string | null;
  createdAt: number;
};

const KEY = "ba-markup-handoff";
const MAX_AGE_MS = 30 * 60 * 1000;

export function saveMarkupHandoff(handoff: MarkupHandoff): boolean {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(handoff));
    return true;
  } catch {
    // Storage full or blocked: hand over without the picture rather than not at all.
    try {
      window.sessionStorage.setItem(KEY, JSON.stringify({ ...handoff, picture: null }));
      return true;
    } catch {
      return false;
    }
  }
}

/** The waiting handoff for this form and contract, removed as it is read; null when none, stale or for elsewhere. */
export function takeMarkupHandoff(kind: MarkupHandoff["kind"], contractId: string): MarkupHandoff | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as MarkupHandoff;
    if (value.kind !== kind || value.contractId !== contractId) return null;
    window.sessionStorage.removeItem(KEY);
    return Date.now() - value.createdAt <= MAX_AGE_MS ? value : null;
  } catch {
    return null;
  }
}

/** The picture as a file for the form's upload. */
export async function handoffPictureFile(handoff: MarkupHandoff): Promise<File | null> {
  if (!handoff.picture?.startsWith("data:image/")) return null;
  try {
    const blob = await (await fetch(handoff.picture)).blob();
    return new File([blob], `drawing-pin-${handoff.pinNumber}-page-${handoff.page}.jpg`, {
      type: blob.type || "image/jpeg",
    });
  } catch {
    return null;
  }
}

/** Wording for the prefilled forms, English and Arabic. */
export const markupHandoffCopy = {
  en: {
    filledFrom: "Filled in from pin {pin} on {drawing}, page {page}. Check it and complete the rest before sending.",
    pictureAttached: "Picture of the marked area attached: {name}",
    subject: "Pin {pin} on {drawing}, page {page}",
    body: "Pin {pin} on drawing {drawing}, page {page}.{text} See the attached picture of the marked area.",
    location: "{drawing}, page {page}, pin {pin}",
  },
  ar: {
    filledFrom: "تمت التعبئة من الدبوس {pin} على {drawing}، الصفحة {page}. راجعها وأكمل الباقي قبل الإرسال.",
    pictureAttached: "أُرفقت صورة المنطقة المحددة: {name}",
    subject: "الدبوس {pin} على {drawing}، الصفحة {page}",
    body: "الدبوس {pin} على الرسم {drawing}، الصفحة {page}.{text} انظر الصورة المرفقة للمنطقة المحددة.",
    location: "{drawing}، الصفحة {page}، الدبوس {pin}",
  },
} as const;

export function fillHandoff(
  template: string,
  handoff: MarkupHandoff,
  locale: "en" | "ar",
  extra: Record<string, string> = {},
) {
  const number = (value: number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(value);
  const values: Record<string, string> = {
    pin: number(handoff.pinNumber),
    drawing: handoff.drawingLabel,
    page: number(handoff.page),
    text: handoff.pinText ? ` ${handoff.pinText}.` : "",
    ...extra,
  };
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}
