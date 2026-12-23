"use client";

import { useEffect, useMemo, useState } from "react";

/**
 * Spec 359 part 4: the company's work-items library inside the tender BOQ sheet. Lines copy an item's description and
 * unit (they never link: changing the library later does not change a BOQ), a typed line can be saved as a new item,
 * and a section can start from a category. Nothing here changes the sealed BOQ format.
 */
import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { csrfToken, type RateItem } from "@/lib/company/rates";
import { categoryTitle, inLanguage, itemDescription, matches, type WorkCategory } from "@/lib/company/work-items";
import { type BoqLibraryCopy, boqLibraryCopy } from "@/lib/i18n/boq-library-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import { unitLabel } from "@/lib/units/unit-label";

export type WorkLibrary =
  | { status: "loading" }
  | { status: "off" }
  | { status: "ready"; items: RateItem[]; categories: WorkCategory[]; canEdit: boolean };

/** Reads the company's library once. Any failure leaves the sheet as it was ("off"). */
export function useWorkLibrary(): [WorkLibrary, (item: RateItem) => void] {
  const [library, setLibrary] = useState<WorkLibrary>({ status: "loading" });
  useEffect(() => {
    let live = true;
    const read = async (path: string) => {
      const response = await fetch(path, { credentials: "same-origin", cache: "no-store" });
      const payload = (await response.json().catch(() => null)) as { data?: Record<string, unknown> } | null;
      return response.ok ? (payload?.data ?? null) : null;
    };
    void Promise.all([read("/api/company/rate-items"), read("/api/company/work-categories")])
      .then(([items, tree]) => {
        if (!live) return;
        if (!items || !tree || !Array.isArray(items.items) || !Array.isArray(tree.categories)) {
          setLibrary({ status: "off" });
          return;
        }
        setLibrary({
          status: "ready",
          items: items.items as RateItem[],
          categories: tree.categories as WorkCategory[],
          canEdit: tree.canEdit === true,
        });
      })
      .catch(() => live && setLibrary({ status: "off" }));
    return () => {
      live = false;
    };
  }, []);
  const add = (item: RateItem) =>
    setLibrary((current) => (current.status === "ready" ? { ...current, items: [...current.items, item] } : current));
  return [library, add];
}

export { categoryTitle };

export function activeCategories(library: WorkLibrary): WorkCategory[] {
  return library.status === "ready" ? library.categories.filter((category) => category.active) : [];
}

/** Owner request 18 Dec 2026: a BOQ section picked from the library is titled "Category — Subcategory CSI". */
export function sectionTitleFor(
  locale: DashboardLocale,
  category: WorkCategory,
  sub: WorkCategory["subcategories"][number] | null,
) {
  const head = inLanguage(locale, category.nameAr, category.nameEn);
  if (!sub) return head;
  return `${head} — ${inLanguage(locale, sub.nameAr, sub.nameEn)}${sub.csiCode ? ` ${sub.csiCode}` : ""}`.slice(0, 200);
}

/** A free code for a new library item under a subcategory: BQ-<CSI digits>-NN. */
export function suggestCode(library: Extract<WorkLibrary, { status: "ready" }>, subcategoryId: string): string {
  const sub = library.categories.flatMap((category) => category.subcategories).find((one) => one.id === subcategoryId);
  const digits = (sub?.csiCode ?? "").replace(/\D/g, "") || "000000";
  const taken = new Set(library.items.map((item) => item.code.toUpperCase()));
  for (let n = 1; n < 1000; n++) {
    const code = `BQ-${digits}-${String(n).padStart(2, "0")}`;
    if (!taken.has(code)) return code;
  }
  return `BQ-${digits}-${Date.now() % 100000}`;
}

function Dialog({
  title,
  locale,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  locale: DashboardLocale;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
        className={`bg-background grid max-h-[90vh] w-full gap-4 overflow-auto rounded-xl border p-5 shadow-xl ${wide ? "max-w-5xl" : "max-w-3xl"}`}
        dir={locale === "ar" ? "rtl" : "ltr"}
      >
        <h3 className="text-base font-semibold">{title}</h3>
        {children}
      </div>
    </div>
  );
}

/** Tick library items; they come back as plain lines (description in the reader's language, unit, no quantity). */
export function LibraryPicker({
  locale,
  library,
  onAdd,
  onClose,
  room,
  initialCategoryId = "",
  initialSubcategoryId = "",
}: {
  locale: DashboardLocale;
  library: Extract<WorkLibrary, { status: "ready" }>;
  onAdd: (lines: { description: string; unit: string }[]) => void;
  onClose: () => void;
  room: number;
  initialCategoryId?: string;
  initialSubcategoryId?: string;
}) {
  const words = boqLibraryCopy[locale];
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  // The section's own subcategory narrows the list until another category is chosen.
  const [subId, setSubId] = useState(initialSubcategoryId);
  const [ticked, setTicked] = useState<string[]>([]);
  const groups = useMemo(() => {
    const out: { key: string; title: string; csi: string | null; items: RateItem[] }[] = [];
    for (const category of library.categories) {
      if (!category.active || (categoryId && category.id !== categoryId)) continue;
      for (const sub of category.subcategories) {
        if (!sub.active || (subId && sub.id !== subId)) continue;
        const items = library.items.filter(
          (item) =>
            item.active &&
            item.subcategoryId === sub.id &&
            matches(
              query,
              item.code,
              item.description,
              item.descriptionAr,
              item.descriptionEn,
              sub.csiCode,
              sub.nameAr,
              sub.nameEn,
              category.nameAr,
              category.nameEn,
            ),
        );
        if (items.length > 0) {
          out.push({
            key: sub.id,
            title: `${inLanguage(locale, category.nameAr, category.nameEn)} › ${inLanguage(locale, sub.nameAr, sub.nameEn)}`,
            csi: sub.csiCode,
            items,
          });
        }
      }
    }
    if (!categoryId) {
      const loose = library.items.filter(
        (item) =>
          item.active &&
          item.subcategoryId === null &&
          matches(query, item.code, item.description, item.descriptionAr, item.descriptionEn),
      );
      if (loose.length > 0) out.push({ key: "loose", title: "—", csi: null, items: loose });
    }
    return out;
  }, [library, query, categoryId, subId, locale]);
  const byId = new Map(library.items.map((item) => [item.id, item]));
  const toggle = (id: string) =>
    setTicked((current) => {
      if (current.includes(id)) return current.filter((one) => one !== id);
      return current.length < room ? [...current, id] : current;
    });

  return (
    <Dialog title={words.pickTitle} locale={locale} onClose={onClose}>
      <p className="text-muted-foreground text-sm">{words.pickHelp}</p>
      {library.items.length === 0 ? (
        <p className="rounded-md border border-dashed p-3 text-sm">{words.emptyLibrary}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              aria-label={words.search}
              placeholder={words.search}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="bg-background h-9 min-w-56 flex-1 rounded-md border px-3 text-sm"
            />
            <select
              aria-label={words.allCategories}
              value={categoryId}
              onChange={(event) => {
                setCategoryId(event.target.value);
                setSubId("");
              }}
              className="bg-background h-9 rounded-md border px-2 text-sm"
            >
              <option value="">{words.allCategories}</option>
              {library.categories
                .filter((category) => category.active)
                .map((category) => (
                  <option key={category.id} value={category.id}>
                    {inLanguage(locale, category.nameAr, category.nameEn)}
                  </option>
                ))}
            </select>
          </div>
          <div className="grid max-h-[50vh] gap-3 overflow-auto rounded-md border p-2">
            {groups.length === 0 ? <p className="text-muted-foreground p-2 text-sm">{words.noMatch}</p> : null}
            {groups.map((group) => (
              <fieldset key={group.key} className="grid gap-1">
                <legend className="text-muted-foreground px-1 text-xs font-semibold">
                  {group.title}
                  {group.csi ? (
                    <bdi dir="ltr" className="ms-1.5 font-mono font-normal">
                      {group.csi}
                    </bdi>
                  ) : null}
                </legend>
                {group.items.map((item) => (
                  <label
                    key={item.id}
                    className="hover:bg-muted flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-sm"
                  >
                    <input
                      type="checkbox"
                      className="accent-primary mt-1 size-4"
                      checked={ticked.includes(item.id)}
                      onChange={() => toggle(item.id)}
                    />
                    <span dir="ltr" className="text-muted-foreground w-24 shrink-0 font-mono text-xs leading-6">
                      {item.code}
                    </span>
                    <span className="flex-1" dir="auto">
                      {itemDescription(locale, item)}
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs leading-6" dir="auto">
                      {unitLabel(item.unit, locale)}
                    </span>
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </>
      )}
      <div className="bg-background sticky bottom-0 -mb-5 pt-2 pb-5 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={ticked.length === 0}
          onClick={() =>
            onAdd(
              ticked
                .map((id) => byId.get(id))
                .filter((item): item is RateItem => Boolean(item))
                .map((item) => ({
                  description: itemDescription(locale, item).slice(0, 2000),
                  unit: unitLabel(item.unit, locale).slice(0, 20),
                })),
            )
          }
        >
          {interpolate(words.addLines, { n: ticked.length })}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          {words.cancel}
        </Button>
      </div>
    </Dialog>
  );
}

/**
 * Owner request 18 Dec 2026: one window to start a BOQ section from the library. The library tree (category ▸
 * subcategory, as on the library page) is on the side; the chosen branch's items are ticked on the other side; Add makes
 * the section with its title and the ticked lines in one go.
 */
export function SectionPicker({
  locale,
  library,
  room,
  onAdd,
  onClose,
}: {
  locale: DashboardLocale;
  library: Extract<WorkLibrary, { status: "ready" }>;
  room: number;
  /** One entry per section to make, in library order. */
  onAdd: (
    choices: {
      categoryId: string;
      subcategoryId: string;
      lines: { description: string; unit: string }[];
    }[],
  ) => void;
  onClose: () => void;
}) {
  const words = boqLibraryCopy[locale];
  const categories = library.categories.filter((category) => category.active);
  const itemById = new Map(library.items.map((item) => [item.id, item]));
  const [open, setOpen] = useState<string[]>([]);
  const [pick, setPick] = useState<{ categoryId: string; subcategoryId: string } | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const countFor = (subIds: string[]) =>
    library.items.filter((item) => item.active && item.subcategoryId && subIds.includes(item.subcategoryId)).length;
  const category = pick ? categories.find((one) => one.id === pick.categoryId) : undefined;
  const sub =
    category && pick?.subcategoryId ? category.subcategories.find((one) => one.id === pick.subcategoryId) : null;
  const subIds = category
    ? sub
      ? [sub.id]
      : category.subcategories.filter((one) => one.active).map((one) => one.id)
    : [];
  // Owner request 18 Dec 2026: one search over the whole library. With a category chosen it narrows to that category.
  const searching = query.trim() !== "";
  const subInfo = new Map(
    categories.flatMap((one) =>
      one.subcategories.filter((item) => item.active).map((item) => [item.id, { category: one, sub: item }] as const),
    ),
  );
  const found = searching
    ? library.items.filter(
        (item) =>
          item.active &&
          item.subcategoryId !== null &&
          subInfo.has(item.subcategoryId) &&
          matches(query, item.code, item.description, item.descriptionAr, item.descriptionEn),
      )
    : [];
  const foundIn = (ids: string[]) =>
    found.filter((item) => item.subcategoryId !== null && ids.includes(item.subcategoryId)).length;
  const items = category
    ? library.items.filter(
        (item) =>
          item.active &&
          item.subcategoryId !== null &&
          subIds.includes(item.subcategoryId) &&
          matches(query, item.code, item.description, item.descriptionAr, item.descriptionEn),
      )
    : found.slice(0, 300);
  // Owner request 18 Dec 2026: ticks stay when moving to another category, so one window can fill several sections.
  const choose = (categoryId: string, subcategoryId: string) => {
    setPick({ categoryId, subcategoryId });
  };
  const tickedIn = (ids: string[]) =>
    ticked.filter((id) => {
      const sub = itemById.get(id)?.subcategoryId;
      return sub ? ids.includes(sub) : false;
    }).length;
  // Ticked items grouped by subcategory, in library order: each group becomes one section.
  const groups = categories.flatMap((one) =>
    one.subcategories
      .filter((item) => item.active)
      .map((item) => ({
        categoryId: one.id,
        subcategoryId: item.id,
        lines: library.items
          .filter((row) => row.subcategoryId === item.id && ticked.includes(row.id))
          .map((row) => ({
            description: itemDescription(locale, row).slice(0, 2000),
            unit: unitLabel(row.unit, locale).slice(0, 20),
          })),
      }))
      .filter((group) => group.lines.length > 0),
  );
  const toggle = (id: string) =>
    setTicked((current) => {
      if (current.includes(id)) return current.filter((one) => one !== id);
      return current.length < room ? [...current, id] : current;
    });
  const allTicked = items.length > 0 && items.every((item) => ticked.includes(item.id));
  const row = (active: boolean) =>
    `flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm transition-colors ${
      active ? "bg-primary text-primary-foreground" : "hover:bg-muted"
    }`;
  const pill = (n: number, active: boolean) => (
    <span
      className={`ms-auto inline-flex h-5 min-w-7 items-center justify-center rounded-full px-1.5 text-xs tabular-nums ${
        active
          ? "bg-primary-foreground/20"
          : n === 0
            ? "bg-muted text-muted-foreground/60"
            : "bg-muted text-muted-foreground"
      }`}
    >
      {n}
    </span>
  );

  return (
    <Dialog title={words.sectionPickTitle} locale={locale} onClose={onClose} wide>
      <p className="text-muted-foreground text-sm">{words.sectionPickHelp}</p>
      <div className="relative">
        <Search
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
        />
        <input
          type="search"
          aria-label={words.searchWholeLibrary}
          placeholder={words.searchWholeLibrary}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            if (event.target.value.trim() !== "") setPick(null);
          }}
          className="bg-background focus-visible:ring-ring h-10 w-full rounded-md border ps-9 pe-3 text-sm focus-visible:ring-2 focus-visible:outline-none"
        />
      </div>
      <div className="grid min-h-[50vh] gap-3 md:grid-cols-[18rem_1fr]">
        <nav aria-label={words.sectionPickTitle} className="max-h-[55vh] overflow-auto rounded-md border p-1.5">
          {searching && found.length === 0 ? (
            <p className="text-muted-foreground p-2 text-sm">{words.noMatch}</p>
          ) : null}
          {categories.map((one) => {
            const allSubs = one.subcategories.filter((item) => item.active);
            const subs = searching ? allSubs.filter((item) => foundIn([item.id]) > 0) : allSubs;
            if (searching && subs.length === 0) return null;
            const expanded = searching || open.includes(one.id);
            const chosen = pick?.categoryId === one.id && !pick.subcategoryId;
            return (
              <div key={one.id}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  className={row(chosen)}
                  onClick={() => {
                    setOpen((current) =>
                      current.includes(one.id) ? current.filter((id) => id !== one.id) : [...current, one.id],
                    );
                    choose(one.id, "");
                  }}
                >
                  <span
                    aria-hidden
                    className={`inline-block transition-transform ${expanded ? "rotate-90" : "rtl:rotate-180"}`}
                  >
                    ›
                  </span>
                  <span className="font-medium">{inLanguage(locale, one.nameAr, one.nameEn)}</span>
                  {tickedIn(subs.map((item) => item.id)) > 0 ? (
                    <span className={`ms-auto text-xs font-semibold ${chosen ? "" : "text-primary"}`}>
                      ✓ {tickedIn(subs.map((item) => item.id))}
                    </span>
                  ) : null}
                  {pill(
                    searching ? foundIn(subs.map((item) => item.id)) : countFor(subs.map((item) => item.id)),
                    chosen,
                  )}
                </button>
                {expanded
                  ? subs.map((item) => {
                      const active = pick?.subcategoryId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`${row(active)} ps-7`}
                          onClick={() => choose(one.id, item.id)}
                        >
                          <span className="grid">
                            <span>{inLanguage(locale, item.nameAr, item.nameEn)}</span>
                            {item.csiCode ? (
                              <bdi
                                dir="ltr"
                                className={`font-mono text-[11px] ${active ? "opacity-80" : "text-muted-foreground"}`}
                              >
                                {item.csiCode}
                              </bdi>
                            ) : null}
                          </span>
                          {tickedIn([item.id]) > 0 ? (
                            <span className={`ms-auto text-xs font-semibold ${active ? "" : "text-primary"}`}>
                              ✓ {tickedIn([item.id])}
                            </span>
                          ) : null}
                          {pill(searching ? foundIn([item.id]) : countFor([item.id]), active)}
                        </button>
                      );
                    })
                  : null}
              </div>
            );
          })}
        </nav>
        <section className="grid content-start gap-2 rounded-md border p-3">
          {!category && !searching ? (
            <p className="text-muted-foreground grid h-full place-items-center p-6 text-center text-sm">
              {words.sectionChooseHint}
            </p>
          ) : (
            <>
              {category ? (
                <p className="text-sm">
                  <span className="text-muted-foreground">{words.sectionWillBe}</span>{" "}
                  <b>{sectionTitleFor(locale, category, sub ?? null)}</b>
                </p>
              ) : (
                <p className="text-muted-foreground text-sm">
                  {interpolate(words.foundInLibrary, { n: found.length })}
                </p>
              )}
              {items.length === 0 && !query ? (
                <p className="rounded-md border border-dashed p-3 text-sm">{words.noItemsHere}</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-sm">
                      <input
                        type="checkbox"
                        className="accent-primary size-4"
                        checked={allTicked}
                        onChange={() =>
                          setTicked((current) => {
                            const here = items.map((item) => item.id);
                            if (allTicked) return current.filter((id) => !here.includes(id));
                            const rest = here.filter((id) => !current.includes(id));
                            return [...current, ...rest.slice(0, Math.max(0, room - current.length))];
                          })
                        }
                      />
                      {words.tickAll}
                    </label>
                  </div>
                  <div className="grid max-h-[42vh] gap-0.5 overflow-auto">
                    {items.length === 0 ? <p className="text-muted-foreground p-2 text-sm">{words.noMatch}</p> : null}
                    {items.map((item) => (
                      <label
                        key={item.id}
                        className="hover:bg-muted flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-sm"
                      >
                        <input
                          type="checkbox"
                          className="accent-primary mt-1 size-4"
                          checked={ticked.includes(item.id)}
                          onChange={() => toggle(item.id)}
                        />
                        <span className="grid flex-1">
                          <span dir="auto">{itemDescription(locale, item)}</span>
                          {!sub && item.subcategoryId && subInfo.get(item.subcategoryId) ? (
                            <span className="text-muted-foreground text-xs">
                              {sectionTitleFor(
                                locale,
                                subInfo.get(item.subcategoryId)!.category,
                                subInfo.get(item.subcategoryId)!.sub,
                              )}
                            </span>
                          ) : null}
                        </span>
                        <span
                          className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 text-xs leading-5"
                          dir="auto"
                        >
                          {unitLabel(item.unit, locale)}
                        </span>
                      </label>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </div>
      {groups.length > 0 ? (
        <div className="bg-muted/40 grid gap-1 rounded-md border p-2 text-sm">
          <p className="font-medium">{interpolate(words.willAddSections, { n: groups.length })}</p>
          <ul className="text-muted-foreground grid gap-0.5 text-xs">
            {groups.map((group) => {
              const one = categories.find((item) => item.id === group.categoryId);
              const sub = one?.subcategories.find((item) => item.id === group.subcategoryId) ?? null;
              return one ? (
                <li key={group.subcategoryId} className="flex items-center gap-2">
                  <span className="flex-1">
                    {sectionTitleFor(locale, one, sub)} · {interpolate(words.itemsCount, { n: group.lines.length })}
                  </span>
                  <button
                    type="button"
                    className="text-destructive hover:underline"
                    onClick={() =>
                      setTicked((current) =>
                        current.filter((id) => itemById.get(id)?.subcategoryId !== group.subcategoryId),
                      )
                    }
                  >
                    {words.untick}
                  </button>
                </li>
              ) : null;
            })}
          </ul>
        </div>
      ) : null}
      <div className="bg-background sticky bottom-0 -mb-5 pt-2 pb-5 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={!category && groups.length === 0}
          onClick={() => {
            if (groups.length > 0) onAdd(groups);
            else if (pick) onAdd([{ ...pick, lines: [] }]);
          }}
        >
          {groups.length > 0
            ? interpolate(words.addSectionsWith, { s: groups.length, n: ticked.length })
            : words.addSection}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          {words.cancel}
        </Button>
      </div>
    </Dialog>
  );
}

const CODE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/;

/** A typed line becomes a library item under a chosen subcategory. The BOQ line itself does not change. */
export function SaveToLibrary({
  locale,
  library,
  line,
  onSaved,
  onClose,
  initialSubcategoryId = "",
}: {
  locale: DashboardLocale;
  library: Extract<WorkLibrary, { status: "ready" }>;
  line: { description: string; unit: string };
  onSaved: (item: RateItem) => void;
  onClose: () => void;
  initialSubcategoryId?: string;
}) {
  const words = boqLibraryCopy[locale];
  // Owner request 18 Dec 2026: the section's subcategory and a free code are filled in; both can be changed.
  const [subcategoryId, setSubcategoryIdRaw] = useState(initialSubcategoryId);
  const [code, setCode] = useState(initialSubcategoryId ? suggestCode(library, initialSubcategoryId) : "");
  const [codeTouched, setCodeTouched] = useState(false);
  const setSubcategoryId = (id: string) => {
    setSubcategoryIdRaw(id);
    if (!codeTouched) setCode(id ? suggestCode(library, id) : "");
  };
  const [description, setDescription] = useState(line.description.trim().slice(0, 300));
  const [unit, setUnit] = useState(line.unit.trim().slice(0, 20));
  const [state, setState] = useState<{ kind: "idle" | "saving" } | { kind: "error"; text: string }>({ kind: "idle" });

  async function save() {
    if (!subcategoryId || !CODE.test(code.trim()) || !description.trim() || !unit.trim()) {
      setState({ kind: "error", text: words.needAll });
      return;
    }
    setState({ kind: "saving" });
    const text = description.trim();
    const arabic = /\p{Script=Arabic}/u.test(text);
    try {
      const response = await fetch("/api/company/rate-items", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
        body: JSON.stringify({
          recordVersion: 0,
          item: {
            code: code.trim(),
            subcategoryId,
            nameAr: null,
            nameEn: null,
            descriptionAr: arabic ? text : null,
            descriptionEn: arabic ? null : text,
            unit: unit.trim(),
            defaultQuantity: null,
            discipline: null,
            crew: null,
            outputPerDay: null,
            notes: null,
            parts: [],
          },
        }),
      });
      const payload = (await response.json().catch(() => null)) as { code?: string; data?: RateItem } | null;
      if (response.ok && payload?.data) {
        onSaved(payload.data);
        return;
      }
      const reasons: Record<string, keyof BoqLibraryCopy> = { DUPLICATE_CODE: "duplicate", FORBIDDEN: "denied" };
      const reason = reasons[payload?.code ?? ""] ?? "failed";
      setState({ kind: "error", text: words[reason] as string });
    } catch {
      setState({ kind: "error", text: words.failed });
    }
  }

  const box = "bg-background h-9 w-full rounded-md border px-2 text-sm";
  return (
    <Dialog title={words.saveTitle} locale={locale} onClose={onClose}>
      <p className="text-muted-foreground text-sm">{words.saveHelp}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm sm:col-span-2">
          {words.subcategory}
          <select className={box} value={subcategoryId} onChange={(event) => setSubcategoryId(event.target.value)}>
            <option value="">{words.chooseSubcategory}</option>
            {library.categories
              .filter((category) => category.active)
              .map((category) => (
                <optgroup key={category.id} label={inLanguage(locale, category.nameAr, category.nameEn)}>
                  {category.subcategories
                    .filter((sub) => sub.active)
                    .map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.csiCode ? `${sub.csiCode} · ` : ""}
                        {inLanguage(locale, sub.nameAr, sub.nameEn)}
                      </option>
                    ))}
                </optgroup>
              ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          {words.code}
          <input
            className={box}
            dir="ltr"
            maxLength={40}
            value={code}
            onChange={(event) => {
              setCodeTouched(true);
              setCode(event.target.value);
            }}
            aria-describedby="boq-library-code-help"
          />
          <span id="boq-library-code-help" className="text-muted-foreground text-xs">
            {words.codeHelp}
          </span>
        </label>
        <label className="grid gap-1 text-sm">
          {words.unit}
          <input
            className={box}
            dir="auto"
            maxLength={20}
            value={unit}
            onChange={(event) => setUnit(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm sm:col-span-2">
          {words.description}
          <textarea
            className="bg-background w-full rounded-md border px-2 py-1.5 text-sm"
            dir="auto"
            rows={3}
            maxLength={300}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
      </div>
      {state.kind === "error" ? (
        <p role="alert" className="text-destructive text-sm">
          {state.text}
        </p>
      ) : null}
      <div className="bg-background sticky bottom-0 -mb-5 pt-2 pb-5 flex gap-2">
        <Button type="button" disabled={state.kind === "saving"} onClick={() => void save()}>
          {state.kind === "saving" ? words.saving : words.save}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          {words.cancel}
        </Button>
      </div>
    </Dialog>
  );
}
