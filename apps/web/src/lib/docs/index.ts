import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { DOCS_AR } from "./ar";
import { MORE_AR } from "./ar/more";
import { DOCS_EN } from "./en";
import { MORE_EN } from "./en/more";

/**
 * The documentation: its menu, and the reader for the small Markdown subset the pages are written in.
 * The same pages are shown on the website (/docs) and inside the system (/dashboard/help/docs).
 */
export const DOC_GROUPS: ReadonlyArray<{ name: Record<DashboardLocale, string>; slugs: readonly string[] }> = [
  {
    name: { en: "Getting started", ar: "البداية" },
    slugs: ["introduction", "sign-in", "finding-your-way", "company-setup", "projects-team"],
  },
  { name: { en: "Design", ar: "التصميم" }, slugs: ["drawings", "transmittals", "review-approval"] },
  {
    name: { en: "Tender", ar: "المناقصة" },
    slugs: ["work-items-boq", "publish-tender", "prequalification", "bidding", "opening-award"],
  },
  { name: { en: "Contract", ar: "العقد" }, slugs: ["contract", "handover-programme"] },
  {
    name: { en: "Site", ar: "الموقع" },
    slugs: ["site-inspections", "site-quality", "site-daily-work", "stores-equipment"],
  },
  { name: { en: "Money and completion", ar: "المال والإنجاز" }, slugs: ["payments", "changes-completion"] },
  { name: { en: "Reference", ar: "المرجع" }, slugs: ["roles", "records-privacy", "ai-helpers", "troubleshooting"] },
];

export const DOC_SLUGS: readonly string[] = DOC_GROUPS.flatMap((group) => group.slugs);

export const DOC_COPY = {
  en: {
    title: "Documentation",
    description: "How Blueprint Authority works, from the first drawing to the last payment.",
    search: "Search the docs",
    noResults: "Nothing found.",
    menu: "Documentation menu",
    onThisPage: "On this page",
    previous: "Previous",
    next: "Next",
    openDocs: "Open the documentation",
    backToTop: "Back to top",
    enlarge: "Click to enlarge",
    moreTitle: "Need more detail?",
    moreText: "The full manual is inside the system: every field, button and common error.",
    moreButton: "Open the full manual",
  },
  ar: {
    title: "الدليل",
    description: "كيف تعمل Blueprint Authority، من أول رسمة إلى آخر دفعة.",
    search: "ابحث في الدليل",
    noResults: "لا توجد نتائج.",
    menu: "قائمة الدليل",
    onThisPage: "في هذه الصفحة",
    previous: "السابق",
    next: "التالي",
    openDocs: "افتح الدليل",
    backToTop: "العودة إلى الأعلى",
    enlarge: "اضغط للتكبير",
    moreTitle: "تحتاج تفاصيل أكثر؟",
    moreText: "الدليل الكامل داخل النظام: كل حقل وزر ورسالة خطأ شائعة.",
    moreButton: "افتح الدليل الكامل",
  },
} as const;

export type DocBlock =
  | { kind: "heading"; level: 2 | 3; id: string; text: string }
  | { kind: "paragraph" | "note"; text: string }
  | { kind: "bullets" | "steps"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "image"; alt: string; src: string };

export type DocPage = { slug: string; title: string; blocks: DocBlock[] };

/** A page's text. `full` adds the extra detail, which comes after the short page so section links still match. */
function source(locale: DashboardLocale, slug: string, full: boolean) {
  const text = (locale === "ar" ? DOCS_AR : DOCS_EN)[slug] ?? "";
  const more = full ? (locale === "ar" ? MORE_AR : MORE_EN)[slug] : undefined;
  return more ? `${text.trim()}\n\n${more.trim()}` : text;
}

const cells = (line: string) =>
  line
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());

export function docPage(locale: DashboardLocale, slug: string, full = false): DocPage | null {
  if (!DOC_SLUGS.includes(slug)) return null;
  const text = source(locale, slug, full);
  if (!text) return null;

  let title = "";
  let headings = 0;
  const blocks: DocBlock[] = [];
  // Blank lines separate blocks; inside a block every line is of the same kind.
  for (const chunk of text.trim().split(/\n{2,}/)) {
    const lines = chunk.split("\n");
    const first = lines[0];
    if (first.startsWith("# ")) title = first.slice(2);
    else if (first.startsWith("## ") || first.startsWith("### ")) {
      // Numbered ids, so a link to a section still works after switching language.
      headings += 1;
      const level = first.startsWith("### ") ? 3 : 2;
      blocks.push({ kind: "heading", level, id: `section-${headings}`, text: first.slice(level + 1) });
    } else if (first.startsWith("> ")) blocks.push({ kind: "note", text: lines.map((l) => l.slice(2)).join(" ") });
    else if (first.startsWith("- ")) blocks.push({ kind: "bullets", items: lines.map((l) => l.slice(2)) });
    else if (/^\d+\. /.test(first)) blocks.push({ kind: "steps", items: lines.map((l) => l.replace(/^\d+\. /, "")) });
    else if (first.startsWith("|")) {
      const [head, ...rows] = lines.map(cells);
      blocks.push({ kind: "table", head, rows });
    } else if (first.startsWith("![")) {
      const image = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(first);
      if (image) blocks.push({ kind: "image", alt: image[1], src: image[2] });
    } else blocks.push({ kind: "paragraph", text: lines.join(" ") });
  }
  return { slug, title, blocks };
}

/** What the sidebar and its search box need: every page's title and plain text. */
export function docIndex(locale: DashboardLocale, full = false) {
  return DOC_GROUPS.map((group) => ({
    name: group.name[locale],
    pages: group.slugs.map((slug) => ({
      slug,
      title: docPage(locale, slug)?.title ?? slug,
      text: source(locale, slug, full)
        .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
        .replace(/\]\([a-z-]+\)|[#*>|[\]]/g, " ")
        .toLowerCase(),
    })),
  }));
}
