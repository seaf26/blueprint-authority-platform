"use client";

import { useMemo, useRef, useState } from "react";

import { ChevronDown, FolderInput, Pencil, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { tableToXlsx } from "@/lib/boq-sheet.mjs";
import {
  DISCIPLINES,
  type Discipline,
  fill,
  money,
  numberFrom,
  PART_KINDS,
  type PartKind,
  partsCost,
  plain,
  type RateItem,
  type RateLibrary,
  type RatePart,
  ratesCopy,
  ratesError,
  sendRates,
} from "@/lib/company/rates";
import {
  type GroupedItemInput,
  inLanguage,
  itemDescription,
  matches,
  otherLanguage,
  sendWork,
  type WorkCategory,
  type WorkGroup,
  type WorkSubcategory,
  type WorkTree,
} from "@/lib/company/work-items";
import {
  EXCEL_HEADER,
  IMPORT_FIELDS,
  type ImportField,
  type ImportRow,
  libraryTable,
  readLibraryWorkbook,
} from "@/lib/company/work-items-excel";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { workItemsCopy } from "@/lib/i18n/work-items-copy";
import { unitLabel } from "@/lib/units/unit-label";

const box = "h-9 w-full rounded-md border bg-background px-2 text-sm disabled:opacity-70";

/** Numbers are typed as text so the box can hold "1,250" or a half-typed "0." until saved. */
type PartDraft = Omit<RatePart, "quantity" | "wastePct" | "unitCost"> & {
  quantity: string;
  wastePct: string;
  unitCost: string;
};
type Draft = Omit<GroupedItemInput, "outputPerDay" | "defaultQuantity" | "parts"> & {
  outputPerDay: string;
  defaultQuantity: string;
  parts: PartDraft[];
};

const blank = (subcategoryId: string | null): Draft => ({
  code: "",
  subcategoryId,
  nameAr: null,
  nameEn: null,
  descriptionAr: null,
  descriptionEn: null,
  unit: "",
  defaultQuantity: "",
  discipline: null,
  crew: null,
  outputPerDay: "",
  notes: null,
  parts: [],
});

const toDraft = (item: RateItem): Draft => ({
  code: item.code,
  subcategoryId: item.subcategoryId,
  nameAr: item.nameAr,
  nameEn: item.nameEn,
  // Items saved before spec 359 had their one description filed under its own language by the migration.
  descriptionAr: item.descriptionAr,
  descriptionEn: item.descriptionEn,
  unit: item.unit,
  defaultQuantity: item.defaultQuantity === null ? "" : String(item.defaultQuantity),
  discipline: item.discipline,
  crew: item.crew,
  outputPerDay: item.outputPerDay === null ? "" : String(item.outputPerDay),
  notes: item.notes,
  parts: item.parts.map((part) => ({
    ...part,
    quantity: String(part.quantity),
    wastePct: String(part.wastePct),
    unitCost: String(part.unitCost),
  })),
});

const toParts = (parts: PartDraft[]): RatePart[] =>
  parts.map((part) => ({
    kind: part.kind,
    name: part.name.trim(),
    unit: part.unit.trim(),
    quantity: numberFrom(part.quantity) ?? 0,
    wastePct: numberFrom(part.wastePct) ?? 0,
    unitCost: numberFrom(part.unitCost) ?? 0,
  }));

const toInput = (draft: Draft): GroupedItemInput => ({
  code: draft.code.trim(),
  subcategoryId: draft.subcategoryId,
  nameAr: draft.nameAr?.trim() || null,
  nameEn: draft.nameEn?.trim() || null,
  descriptionAr: draft.descriptionAr?.trim() || null,
  descriptionEn: draft.descriptionEn?.trim() || null,
  unit: draft.unit.trim(),
  defaultQuantity: numberFrom(draft.defaultQuantity),
  discipline: draft.discipline,
  crew: draft.crew?.trim() || null,
  outputPerDay: numberFrom(draft.outputPerDay),
  notes: draft.notes?.trim() || null,
  parts: toParts(draft.parts),
});

function SubcategoryOptions({
  locale,
  tree,
  keep,
}: {
  locale: DashboardLocale;
  tree: WorkCategory[];
  keep: string | null;
}) {
  return tree.map((category) => {
    const subs = category.subcategories.filter((sub) => (sub.active && category.active) || sub.id === keep);
    return subs.length === 0 ? null : (
      <optgroup key={category.id} label={inLanguage(locale, category.nameAr, category.nameEn)}>
        {subs.map((sub) => (
          <option key={sub.id} value={sub.id}>
            {inLanguage(locale, sub.nameAr, sub.nameEn)}
            {/* The CSI code is isolated left-to-right so "04 21 00" never reads backwards in Arabic. */}
            {sub.csiCode ? ` · \u2066${sub.csiCode}\u2069` : ""}
          </option>
        ))}
      </optgroup>
    );
  });
}

function ItemForm({
  locale,
  tree,
  initial,
  busy,
  onSave,
  onCancel,
}: {
  locale: DashboardLocale;
  tree: WorkCategory[];
  initial: Draft;
  busy: boolean;
  onSave: (input: GroupedItemInput) => void;
  onCancel: () => void;
}) {
  const copy = ratesCopy[locale];
  const words = workItemsCopy[locale];
  const [draft, setDraft] = useState(initial);
  const [problem, setProblem] = useState("");
  const cost = partsCost(toParts(draft.parts));
  // A single plain "unit price" line (or none) is shown as one price box instead of a cost line.
  const quickOnly =
    draft.parts.length === 0 ||
    (draft.parts.length === 1 &&
      draft.parts[0].name === words.quickPartName &&
      draft.parts[0].quantity === "1" &&
      draft.parts[0].wastePct === "0");
  const setQuickPrice = (value: string) =>
    setDraft((current) => ({
      ...current,
      parts: value.trim()
        ? [
            {
              kind: current.parts[0]?.kind ?? "material",
              name: words.quickPartName,
              unit: current.unit.trim() || "-",
              quantity: "1",
              wastePct: "0",
              unitCost: value,
            },
          ]
        : [],
    }));
  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const setPart = (index: number, patch: Partial<PartDraft>) =>
    setDraft((current) => ({
      ...current,
      parts: current.parts.map((part, at) => (at === index ? { ...part, ...patch } : part)),
    }));

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const input = toInput(draft);
        if (!input.descriptionAr && !input.descriptionEn) {
          setProblem(words.needDescription);
          return;
        }
        setProblem("");
        onSave(input);
      }}
    >
      {/* Owner request 18 Dec 2026: the form in clear sections — the item, unit, crew, cost lines, notes. */}
      <section className="flex flex-col gap-3">
        <SectionTitle title={words.formItem} help={words.formItemHelp} />
        <div className="grid gap-3 md:grid-cols-[12rem_minmax(0,1fr)]">
          <Field label={copy.code}>
            <input
              className={box}
              dir="ltr"
              required
              maxLength={40}
              value={draft.code}
              onChange={(e) => set({ code: e.target.value })}
            />
          </Field>
          <Field label={words.subcategory}>
            <select
              className={box}
              value={draft.subcategoryId ?? ""}
              onChange={(e) => set({ subcategoryId: e.target.value || null })}
            >
              <option value="">{words.noSubcategory}</option>
              <SubcategoryOptions locale={locale} tree={tree} keep={initial.subcategoryId} />
            </select>
          </Field>
        </div>
        <Field label={words.descriptionAr}>
          <textarea
            className="bg-background min-h-16 w-full rounded-md border px-3 py-2 text-sm"
            dir="rtl"
            lang="ar"
            maxLength={300}
            value={draft.descriptionAr ?? ""}
            onChange={(e) => set({ descriptionAr: e.target.value })}
          />
        </Field>
        <Field label={words.descriptionEn}>
          <textarea
            className="bg-background min-h-16 w-full rounded-md border px-3 py-2 text-sm"
            dir="ltr"
            lang="en"
            maxLength={300}
            value={draft.descriptionEn ?? ""}
            onChange={(e) => set({ descriptionEn: e.target.value })}
          />
        </Field>
        <details className="group rounded-md border px-3 py-2" open={Boolean(draft.nameAr || draft.nameEn)}>
          <summary className="text-muted-foreground cursor-pointer text-sm">{words.shortNames}</summary>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <Field label={words.shortNameAr}>
              <input
                className={box}
                dir="rtl"
                lang="ar"
                maxLength={200}
                value={draft.nameAr ?? ""}
                onChange={(e) => set({ nameAr: e.target.value })}
              />
            </Field>
            <Field label={words.shortNameEn}>
              <input
                className={box}
                dir="ltr"
                lang="en"
                maxLength={200}
                value={draft.nameEn ?? ""}
                onChange={(e) => set({ nameEn: e.target.value })}
              />
            </Field>
          </div>
        </details>
      </section>

      <section className="flex flex-col gap-3 border-t pt-4">
        <SectionTitle title={words.formMeasure} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={copy.unit}>
            <input
              className={box}
              dir="auto"
              required
              maxLength={20}
              value={draft.unit}
              onChange={(e) => set({ unit: e.target.value })}
            />
          </Field>
          <Field label={words.defaultQuantity}>
            <input
              className={box}
              dir="ltr"
              inputMode="decimal"
              value={draft.defaultQuantity}
              onChange={(e) => set({ defaultQuantity: e.target.value })}
            />
          </Field>
          <Field label={copy.discipline}>
            <select
              className={box}
              value={draft.discipline ?? ""}
              onChange={(e) => set({ discipline: (e.target.value || null) as Discipline | null })}
            >
              <option value="">{copy.none}</option>
              {DISCIPLINES.map((discipline) => (
                <option key={discipline} value={discipline}>
                  {copy.disciplines[discipline]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </section>

      <section className="flex flex-col gap-3 border-t pt-4">
        <SectionTitle title={words.formCrew} help={words.formCrewHelp} />
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_14rem]">
          <Field label={copy.crew}>
            <input
              className={box}
              dir="auto"
              maxLength={160}
              value={draft.crew ?? ""}
              onChange={(e) => set({ crew: e.target.value })}
            />
          </Field>
          <Field label={copy.outputPerDay}>
            <div className="flex items-center gap-2">
              <input
                className={box}
                dir="ltr"
                inputMode="decimal"
                value={draft.outputPerDay}
                onChange={(e) => set({ outputPerDay: e.target.value })}
              />
              {draft.unit.trim() ? (
                <span className="text-muted-foreground shrink-0 text-xs">
                  {fill(words.perDay, { unit: draft.unit.trim() })}
                </span>
              ) : null}
            </div>
          </Field>
        </div>
      </section>

      <section className="flex flex-col gap-3 border-t pt-4">
        <SectionTitle title={words.formCost} help={words.formCostHelp} />
        {quickOnly ? (
          // Owner request 18 Dec 2026: one unit price can be typed straight away; it is kept as one cost line.
          <div className="flex flex-col gap-2 rounded-md border border-dashed p-3">
            <Field label={words.quickPrice}>
              <div className="flex items-center gap-2">
                <input
                  className={`${box} max-w-48`}
                  dir="ltr"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={draft.parts[0]?.unitCost ?? ""}
                  onChange={(e) => setQuickPrice(e.target.value)}
                />
                {draft.unit.trim() ? (
                  <span className="text-muted-foreground text-xs">
                    {fill(words.perUnit, { unit: draft.unit.trim() })}
                  </span>
                ) : null}
              </div>
            </Field>
            <p className="text-muted-foreground text-xs">{words.quickPriceHelp}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {draft.parts.map((part, index) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: parts have no identity of their own; the position is the part.
                key={index}
                className="grid gap-2 rounded-md border p-2 sm:grid-cols-[9rem_minmax(0,1fr)]"
              >
                <Field label={copy.kind}>
                  <select
                    className={box}
                    value={part.kind}
                    onChange={(e) => setPart(index, { kind: e.target.value as PartKind })}
                  >
                    {PART_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {copy.kinds[kind]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={copy.name}>
                  <input
                    className={box}
                    dir="auto"
                    required
                    maxLength={160}
                    value={part.name}
                    onChange={(e) => setPart(index, { name: e.target.value })}
                  />
                </Field>
                <div className="grid grid-cols-2 items-end gap-2 sm:col-span-2 sm:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
                  <Field label={copy.unit}>
                    <input
                      className={box}
                      dir="auto"
                      required
                      maxLength={20}
                      value={part.unit}
                      onChange={(e) => setPart(index, { unit: e.target.value })}
                    />
                  </Field>
                  <Field label={copy.quantity}>
                    <input
                      className={box}
                      dir="ltr"
                      inputMode="decimal"
                      value={part.quantity}
                      onChange={(e) => setPart(index, { quantity: e.target.value })}
                    />
                  </Field>
                  <Field label={copy.wastePct}>
                    <input
                      className={box}
                      dir="ltr"
                      inputMode="decimal"
                      value={part.wastePct}
                      onChange={(e) => setPart(index, { wastePct: e.target.value })}
                    />
                  </Field>
                  <Field label={copy.unitCost}>
                    <input
                      className={box}
                      dir="ltr"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={part.unitCost}
                      onChange={(e) => setPart(index, { unitCost: e.target.value })}
                    />
                  </Field>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive size-9"
                    title={copy.remove}
                    aria-label={`${copy.remove} ${index + 1}`}
                    onClick={() =>
                      setDraft((current) => ({ ...current, parts: current.parts.filter((_, at) => at !== index) }))
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit"
          disabled={draft.parts.length >= 30}
          onClick={() =>
            setDraft((current) => ({
              ...current,
              parts: [
                ...current.parts,
                { kind: "material", name: "", unit: "", quantity: "1", wastePct: "0", unitCost: "" },
              ],
            }))
          }
        >
          + {copy.addPart}
        </Button>
        <dl className="bg-muted/40 grid grid-cols-2 gap-x-4 gap-y-1 rounded-md px-3 py-2 text-sm sm:grid-cols-4">
          {(["material", "labour", "equipment"] as const).map((kind) => (
            <div key={kind}>
              <dt className="text-muted-foreground text-xs">{copy[kind]}</dt>
              <dd className="tabular-nums">{money(cost[kind], locale)}</dd>
            </div>
          ))}
          <div>
            <dt className="text-muted-foreground text-xs">{copy.directCost}</dt>
            <dd className="font-semibold tabular-nums">{money(cost.total, locale)}</dd>
          </div>
        </dl>
      </section>

      <section className="flex flex-col gap-3 border-t pt-4">
        <Field label={copy.notes}>
          <textarea
            className="bg-background min-h-16 w-full rounded-md border px-3 py-2 text-sm"
            dir="auto"
            maxLength={2000}
            value={draft.notes ?? ""}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </Field>
      </section>
      {problem ? (
        <p role="alert" className="text-destructive text-sm">
          {problem}
        </p>
      ) : null}
      <div className="bg-background sticky bottom-0 -mx-6 flex gap-2 border-t px-6 py-3">
        <Button type="submit" disabled={busy}>
          {busy ? copy.saving : copy.save}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}

function SectionTitle({ title, help }: { title: string; help?: string }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      {help ? <p className="text-muted-foreground text-xs">{help}</p> : null}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as children.
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted-foreground text-xs font-medium">{label}</span>
      {children}
    </label>
  );
}

type GroupEdit =
  | { kind: "newCategory" }
  | { kind: "newSubcategory"; category: WorkCategory }
  | { kind: "rename"; level: "category" | "subcategory"; group: WorkGroup };

type GroupDraft = { csiCode: string; nameAr: string; nameEn: string; notes: string };

/** Add or rename a category or subcategory: both names, the CSI code and notes. */
function GroupForm({
  locale,
  edit,
  busy,
  onSave,
  onCancel,
}: {
  locale: DashboardLocale;
  edit: GroupEdit;
  busy: boolean;
  onSave: (values: {
    csiCode: string | null;
    nameAr: string | null;
    nameEn: string | null;
    notes: string | null;
  }) => void;
  onCancel: () => void;
}) {
  const words = workItemsCopy[locale];
  const start = edit.kind === "rename" ? edit.group : null;
  const [draft, setDraft] = useState<GroupDraft>({
    csiCode: start?.csiCode ?? "",
    nameAr: start?.nameAr ?? "",
    nameEn: start?.nameEn ?? "",
    notes: start?.notes ?? "",
  });
  const [problem, setProblem] = useState("");
  let title: string = words.newCategory;
  if (edit.kind === "newSubcategory") {
    title = fill(words.newSubcategory, { category: inLanguage(locale, edit.category.nameAr, edit.category.nameEn) });
  } else if (edit.kind === "rename") {
    title = fill(words.renameTitle, { name: inLanguage(locale, edit.group.nameAr, edit.group.nameEn) });
  }
  const set = (patch: Partial<GroupDraft>) => setDraft((current) => ({ ...current, ...patch }));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-3 md:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!draft.nameAr.trim() && !draft.nameEn.trim()) {
              setProblem(words.needName);
              return;
            }
            onSave({
              csiCode: draft.csiCode.trim() || null,
              nameAr: draft.nameAr.trim() || null,
              nameEn: draft.nameEn.trim() || null,
              notes: draft.notes.trim() || null,
            });
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            {words.nameAr}
            <input
              className={box}
              dir="rtl"
              lang="ar"
              maxLength={200}
              value={draft.nameAr}
              onChange={(e) => set({ nameAr: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {words.nameEn}
            <input
              className={box}
              dir="ltr"
              lang="en"
              maxLength={200}
              value={draft.nameEn}
              onChange={(e) => set({ nameEn: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {words.csiCode}
            <input
              className={box}
              dir="ltr"
              maxLength={20}
              pattern="[0-9A-Za-z][0-9A-Za-z .\-]{0,19}"
              placeholder="03 30 00"
              value={draft.csiCode}
              onChange={(e) => set({ csiCode: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {words.notes}
            <input
              className={box}
              dir="auto"
              maxLength={2000}
              value={draft.notes}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </label>
          {problem ? (
            <p role="alert" className="text-destructive text-sm md:col-span-2">
              {problem}
            </p>
          ) : null}
          <div className="flex gap-2 md:col-span-2">
            <Button type="submit" disabled={busy}>
              {words.save}
            </Button>
            <Button type="button" variant="outline" onClick={onCancel}>
              {words.cancel}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

type ImportResult = {
  rows: number;
  added: number;
  updated: number;
  newCategories: number;
  newSubcategories: number;
  notGrouped: number;
  problemCount: number;
  problems: { line: number; problem: string }[];
  saved: boolean;
};

type ImportCheck = { file: string; columns: ImportField[]; rows: ImportRow[]; result: ImportResult };

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const sortByCode = (list: RateItem[]) => [...list].sort((a, b) => a.code.localeCompare(b.code));

/** Spec 359 part 3: what an Excel upload would do, before anything is saved. */
function ImportCheckCard({
  locale,
  check,
  busy,
  onSave,
  onCancel,
}: {
  locale: DashboardLocale;
  check: ImportCheck;
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const words = workItemsCopy[locale];
  const { result } = check;
  const counts = [
    [words.countAdded, result.added],
    [words.countUpdated, result.updated],
    [words.countCategories, result.newCategories],
    [words.countSubcategories, result.newSubcategories],
    [words.countNotGrouped, result.notGrouped],
  ].filter(([, count]) => (count as number) > 0) as [string, number][];
  const problemText = (problem: string) => (words.problems as Record<string, string>)[problem] ?? problem;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{fill(words.importTitle, { file: check.file })}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <p className="text-muted-foreground">{words.importIntro}</p>
        <p className="text-muted-foreground text-xs">
          {fill(words.columnsRead, { list: check.columns.map((field) => words.fields[field]).join(" · ") })}
        </p>
        {result.problemCount > 0 ? (
          <div role="alert" className="flex flex-col gap-2">
            <p className="text-destructive font-medium">{fill(words.importBad, { count: result.problemCount })}</p>
            <ul className="flex flex-col gap-1">
              {result.problems.map((problem) => (
                <li key={`${problem.line}-${problem.problem}`} className="flex gap-2">
                  <span className="text-muted-foreground shrink-0 tabular-nums">
                    {fill(words.row, { line: problem.line })}
                  </span>
                  <span>{problemText(problem.problem)}</span>
                </li>
              ))}
            </ul>
            {result.problemCount > result.problems.length ? (
              <p className="text-muted-foreground">
                {fill(words.moreProblems, { count: result.problemCount - result.problems.length })}
              </p>
            ) : null}
          </div>
        ) : (
          <>
            <p className="font-medium">{fill(words.importOk, { rows: result.rows })}</p>
            <ul className="flex flex-wrap gap-2">
              {counts.map(([text, count]) => (
                <li key={text} className="rounded-full border px-3 py-0.5">
                  {fill(text, { count })}
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="flex gap-2">
          {result.problemCount === 0 ? (
            <Button type="button" disabled={busy} onClick={onSave}>
              {words.saveImport}
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={onCancel}>
            {words.cancel}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Spec 346 rate library, grouped by spec 359: category tree on one side, the chosen group's items on the other. */
export function RatesWorkspace({
  locale,
  initial,
  initialTree,
}: {
  locale: DashboardLocale;
  initial: RateLibrary;
  initialTree: WorkTree;
}) {
  const copy = ratesCopy[locale];
  const words = workItemsCopy[locale];
  const canEdit = initial.canEdit;
  const [items, setItems] = useState(initial.items);
  const [tree, setTree] = useState(initialTree.categories);
  const [selected, setSelected] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [showOff, setShowOff] = useState(false);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [groupEdit, setGroupEdit] = useState<GroupEdit | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [moveTarget, setMoveTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [importCheck, setImportCheck] = useState<ImportCheck | null>(null);
  const editingItem = items.find((item) => item.id === editing) ?? null;
  const fallback = (code: string) => ratesError(code, copy);

  const subById = useMemo(() => {
    const map = new Map<string, { sub: WorkSubcategory; category: WorkCategory }>();
    for (const category of tree) for (const sub of category.subcategories) map.set(sub.id, { sub, category });
    return map;
  }, [tree]);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) map.set(item.subcategoryId ?? "loose", (map.get(item.subcategoryId ?? "loose") ?? 0) + 1);
    return map;
  }, [items]);
  const selectedCategory = selected.startsWith("cat:")
    ? (tree.find((one) => `cat:${one.id}` === selected) ?? null)
    : null;
  const selectedSub = subById.get(selected) ?? null;

  const itemMatches = (item: RateItem) =>
    matches(query, item.code, item.description, item.descriptionAr, item.descriptionEn, item.nameAr, item.nameEn);
  const visible = items.filter((item) => {
    if (selected === "loose" && item.subcategoryId !== null) return false;
    if (selectedSub && item.subcategoryId !== selectedSub.sub.id) return false;
    if (selectedCategory && !selectedCategory.subcategories.some((sub) => sub.id === item.subcategoryId)) return false;
    return itemMatches(item);
  });
  // Owner request 18 Dec 2026 (cleaner table): the crew-output and cost columns show only when an item shown has one.
  const showOutput = visible.some((item) => item.outputPerDay !== null);
  const showCost = visible.some((item) => (item.cost?.total ?? 0) > 0);

  function pick(key: string) {
    setSelected(key);
    setChecked(new Set());
    setGroupEdit(null);
    setEditing(null);
    setMessage(null);
  }

  async function save(input: GroupedItemInput) {
    setBusy(true);
    setMessage(null);
    const result = editingItem
      ? await sendRates<RateItem>(
          `/api/company/rate-items/${editingItem.id}`,
          "PUT",
          { item: input, recordVersion: editingItem.recordVersion },
          copy,
        )
      : await sendRates<RateItem>("/api/company/rate-items", "POST", { item: input, recordVersion: 0 }, copy);
    setBusy(false);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    setItems((list) => sortByCode([...list.filter((item) => item.id !== result.data.id), result.data]));
    setEditing(null);
    setMessage({ tone: "ok", text: copy.saved });
  }

  async function remove(item: RateItem) {
    if (!window.confirm(copy.removeConfirm)) return;
    setBusy(true);
    const result = await sendRates(
      `/api/company/rate-items/${item.id}/remove`,
      "POST",
      { recordVersion: item.recordVersion },
      copy,
    );
    setBusy(false);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    setItems((list) => list.filter((one) => one.id !== item.id));
    setEditing(null);
  }

  async function saveGroup(values: {
    csiCode: string | null;
    nameAr: string | null;
    nameEn: string | null;
    notes: string | null;
  }) {
    if (!groupEdit) return;
    await sendGroup(groupEdit, values);
  }

  async function sendGroup(
    edit: GroupEdit,
    values: {
      csiCode: string | null;
      nameAr: string | null;
      nameEn: string | null;
      notes: string | null;
      active?: boolean;
    },
  ) {
    setBusy(true);
    setMessage(null);
    let request: { path: string; method: "POST" | "PUT"; body: unknown } = {
      path: "/api/company/work-categories",
      method: "POST",
      body: { category: values, recordVersion: 0 },
    };
    if (edit.kind === "newSubcategory") {
      request = {
        path: "/api/company/work-subcategories",
        method: "POST",
        body: { subcategory: { ...values, categoryId: edit.category.id }, recordVersion: 0 },
      };
    } else if (edit.kind === "rename") {
      request = {
        path:
          edit.level === "category"
            ? `/api/company/work-categories/${edit.group.id}`
            : `/api/company/work-subcategories/${edit.group.id}`,
        method: "PUT",
        body: { [edit.level]: { active: edit.group.active, ...values }, recordVersion: edit.group.recordVersion },
      };
    }
    const result = await sendWork<WorkTree>(request.path, request.method, request.body, words, fallback);
    setBusy(false);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    setTree(result.data.categories);
    setGroupEdit(null);
    setMessage({ tone: "ok", text: words.saved });
  }

  function toggle(level: "category" | "subcategory", group: WorkGroup) {
    void sendGroup(
      { kind: "rename", level, group },
      { csiCode: group.csiCode, nameAr: group.nameAr, nameEn: group.nameEn, notes: group.notes, active: !group.active },
    );
  }

  async function move() {
    if (!moveTarget || checked.size === 0) return;
    setBusy(true);
    setMessage(null);
    const result = await sendWork<WorkTree & { items: RateItem[] }>(
      "/api/company/rate-items/move",
      "POST",
      { itemIds: [...checked], subcategoryId: moveTarget },
      words,
      fallback,
    );
    setBusy(false);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    setItems(sortByCode(result.data.items));
    setTree(result.data.categories);
    setMessage({ tone: "ok", text: fill(words.moved, { count: checked.size }) });
    setChecked(new Set());
    setMoveTarget("");
  }

  /** The whole library in the one Excel layout (empty libraries give the layout only). */
  function downloadExcel() {
    const header = IMPORT_FIELDS.map((field) => EXCEL_HEADER[field]);
    const bytes = tableToXlsx(words.sheetName, header, libraryTable(items, tree), {
      rtl: locale === "ar",
      widths: [14, 48, 48, 9, 12, 26, 26, 30, 30, 12, 30, 38],
      hidden: [IMPORT_FIELDS.indexOf("key")],
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: XLSX_TYPE }));
    link.download = `${words.sheetName}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  /** Reads the file in the browser, then asks the API to check every row; nothing is saved yet. */
  async function checkExcel(file: File) {
    setMessage({ tone: "ok", text: words.reading });
    setImportCheck(null);
    setBusy(true);
    const read = await readLibraryWorkbook(new Uint8Array(await file.arrayBuffer()));
    if (!read.ok) {
      setBusy(false);
      setMessage({ tone: "error", text: words.readProblems[read.reason] });
      return;
    }
    const result = await sendWork<ImportResult>(
      "/api/company/rate-items/import",
      "POST",
      { columns: read.columns, rows: read.rows, save: false },
      words,
      fallback,
    );
    setBusy(false);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    setMessage(null);
    setImportCheck({ file: file.name, columns: read.columns, rows: read.rows, result: result.data });
  }

  async function saveImport() {
    if (!importCheck) return;
    setBusy(true);
    const result = await sendWork<ImportResult & WorkTree & { items?: RateItem[] }>(
      "/api/company/rate-items/import",
      "POST",
      { columns: importCheck.columns, rows: importCheck.rows, save: true },
      words,
      fallback,
    );
    setBusy(false);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    if (!result.data.saved || !result.data.items) {
      // Someone changed the library in between: show the new check.
      setImportCheck({ ...importCheck, result: result.data });
      return;
    }
    setItems(sortByCode(result.data.items));
    setTree(result.data.categories);
    setImportCheck(null);
    setMessage({
      tone: "ok",
      text: fill(words.importSaved, { added: result.data.added, updated: result.data.updated }),
    });
  }

  const treeButton = (key: string, label: React.ReactNode, count: number, extra = "") => (
    <button
      type="button"
      key={key}
      aria-current={selected === key ? "true" : undefined}
      onClick={() => pick(key)}
      className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm ${
        selected === key ? "bg-primary text-primary-foreground" : "hover:bg-muted"
      } ${extra}`}
    >
      <span className="min-w-0 flex-1">{label}</span>
      {/* Owner request 18 Dec 2026: every count is the same small pill; empty ones fade instead of changing shape. */}
      <span
        className={`inline-flex h-5 min-w-7 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-medium tabular-nums ${
          selected === key
            ? "bg-primary-foreground/20 text-primary-foreground"
            : count === 0
              ? "bg-muted/40 text-muted-foreground/50"
              : "bg-muted text-foreground/70"
        }`}
      >
        {count}
      </span>
    </button>
  );

  const groupHeader = (group: WorkGroup, level: "category" | "subcategory", parent: WorkCategory | null) => (
    <div className="flex flex-wrap items-start gap-3">
      <div className="min-w-0 flex-1">
        {parent ? (
          <p className="text-muted-foreground text-xs">{inLanguage(locale, parent.nameAr, parent.nameEn)}</p>
        ) : null}
        <h2 className="flex flex-wrap items-baseline gap-x-2 text-lg font-semibold">
          <span>{inLanguage(locale, group.nameAr, group.nameEn)}</span>
          {group.csiCode ? (
            <bdi dir="ltr" className="text-muted-foreground font-mono text-sm font-normal">
              {group.csiCode}
            </bdi>
          ) : null}
        </h2>
        {otherLanguage(locale, group.nameAr, group.nameEn) ? (
          <p className="text-muted-foreground text-sm">{otherLanguage(locale, group.nameAr, group.nameEn)}</p>
        ) : null}
        <div className="mt-1 flex flex-wrap gap-1 text-xs">
          <span className="rounded-full border px-2">{group.starter ? words.starter : words.own}</span>
          {group.active ? null : <span className="rounded-full border px-2">{words.off}</span>}
        </div>
      </div>
      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => setGroupEdit({ kind: "rename", level, group })}
          >
            {words.editGroup}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => toggle(level, group)}>
            {group.active ? words.switchOff : words.switchOn}
          </Button>
          {level === "category" && group.active ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setGroupEdit({ kind: "newSubcategory", category: group as WorkCategory })}
            >
              {words.addSubcategory}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {canEdit ? null : (
        <p className="rounded-md border border-dashed p-3 text-sm">
          {words.readOnly}
          {initial.canSeeCosts ? null : ` ${copy.costsHidden}`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {canEdit ? (
          <Button type="button" disabled={busy} onClick={() => setEditing("new")}>
            {copy.newItem}
          </Button>
        ) : null}
        {canEdit ? (
          <Button type="button" variant="outline" disabled={busy} onClick={() => setGroupEdit({ kind: "newCategory" })}>
            {words.addCategory}
          </Button>
        ) : null}
        <Button type="button" variant="outline" className="ms-auto" onClick={downloadExcel}>
          {words.downloadExcel}
        </Button>
        {canEdit ? (
          <>
            <Button type="button" variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>
              {words.uploadExcel}
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void checkExcel(file);
              }}
            />
          </>
        ) : null}
      </div>
      {importCheck ? (
        <ImportCheckCard
          locale={locale}
          check={importCheck}
          busy={busy}
          onSave={() => void saveImport()}
          onCancel={() => setImportCheck(null)}
        />
      ) : null}
      {message ? (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={message.tone === "error" ? "text-destructive text-sm" : "text-sm"}
        >
          {message.text}
        </p>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
        <Card className="gap-3 py-4">
          <CardContent className="flex flex-col gap-2 px-3">
            <input
              type="search"
              className="bg-background h-10 w-full rounded-md border px-3 text-base sm:text-sm"
              placeholder={words.search}
              aria-label={words.search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <label className="text-muted-foreground flex items-center gap-2 px-1 text-sm">
              <input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
              {words.showInactive}
            </label>
            <nav aria-label={words.treeLabel} className="flex max-h-[70vh] flex-col gap-0.5 overflow-y-auto">
              {treeButton("all", words.allItems, items.length, "font-medium")}
              {tree.map((category) => {
                const subs = category.subcategories.filter(
                  (sub) =>
                    (showOff || (sub.active && category.active)) &&
                    (matches(query, sub.csiCode, sub.nameAr, sub.nameEn, category.nameAr, category.nameEn) ||
                      items.some((item) => item.subcategoryId === sub.id && itemMatches(item))),
                );
                if ((!showOff && !category.active) || (query.trim() && subs.length === 0)) return null;
                // Owner request 18 Dec 2026 (shorter list): a category shows its sections only when it is picked,
                // one of its sections is picked, or a search is typed.
                const open =
                  query.trim() !== "" ||
                  selected === `cat:${category.id}` ||
                  category.subcategories.some((sub) => sub.id === selected);
                return (
                  <div key={category.id} className="mt-1">
                    {treeButton(
                      `cat:${category.id}`,
                      <span className={`flex items-center gap-1 ${category.active ? "" : "opacity-60"}`}>
                        <ChevronDown
                          aria-hidden
                          className={`size-3.5 shrink-0 transition-transform ${open ? "" : "-rotate-90 rtl:rotate-90"}`}
                        />
                        {inLanguage(locale, category.nameAr, category.nameEn)}
                      </span>,
                      category.subcategories.reduce((sum, sub) => sum + (counts.get(sub.id) ?? 0), 0),
                      "font-semibold",
                    )}
                    <div className={open ? "ms-3 flex flex-col gap-0.5 border-s ps-1" : "hidden"}>
                      {subs.map((sub) =>
                        treeButton(
                          sub.id,
                          // Owner request 18 Dec 2026: the name first, its CSI code on a small line under it, kept
                          // left-to-right so "04 21 00" never reads backwards in Arabic.
                          <span className={`flex flex-col leading-tight ${sub.active ? "" : "opacity-60"}`}>
                            <span>{inLanguage(locale, sub.nameAr, sub.nameEn)}</span>
                            {sub.csiCode ? (
                              <bdi
                                dir="ltr"
                                className={`font-mono text-[10px] ${selected === sub.id ? "opacity-80" : "text-muted-foreground"}`}
                              >
                                {sub.csiCode}
                              </bdi>
                            ) : null}
                          </span>,
                          counts.get(sub.id) ?? 0,
                        ),
                      )}
                    </div>
                  </div>
                );
              })}
              {(counts.get("loose") ?? 0) > 0 ? (
                <div className="mt-1">
                  {treeButton("loose", words.notGrouped, counts.get("loose") ?? 0, "font-semibold")}
                </div>
              ) : null}
            </nav>
          </CardContent>
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          {selectedSub ? groupHeader(selectedSub.sub, "subcategory", selectedSub.category) : null}
          {selectedCategory ? groupHeader(selectedCategory, "category", null) : null}
          {selected === "loose" ? <p className="text-muted-foreground text-sm">{words.notGroupedHelp}</p> : null}
          {groupEdit ? (
            <GroupForm
              key={groupEdit.kind === "rename" ? groupEdit.group.id : groupEdit.kind}
              locale={locale}
              edit={groupEdit}
              busy={busy}
              onSave={(values) => void saveGroup(values)}
              onCancel={() => setGroupEdit(null)}
            />
          ) : null}
          {editing ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {editingItem
                    ? `${copy.edit}: ${inLanguage(locale, editingItem.nameAr, editingItem.nameEn) || editingItem.code}`
                    : copy.newItem}
                </CardTitle>
                {editingItem ? (
                  <p className="text-muted-foreground mt-1 font-mono text-xs" dir="ltr">
                    {editingItem.code}
                  </p>
                ) : null}
              </CardHeader>
              <CardContent>
                <ItemForm
                  key={editing}
                  locale={locale}
                  tree={tree}
                  initial={
                    editingItem ? toDraft(editingItem) : blank(selectedSub?.sub.active ? selectedSub.sub.id : null)
                  }
                  busy={busy}
                  onSave={(input) => void save(input)}
                  onCancel={() => setEditing(null)}
                />
              </CardContent>
            </Card>
          ) : null}
          {canEdit && checked.size > 0 ? (
            // Owner request 18 Dec 2026: one clear action bar for the ticked items (count, clear, where to, move).
            <div className="border-primary/30 bg-primary/5 sticky top-2 z-10 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 shadow-sm">
              <span className="bg-primary text-primary-foreground inline-flex h-7 items-center rounded-full px-3 text-sm font-medium tabular-nums">
                {fill(words.selected, { count: checked.size })}
              </span>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
                onClick={() => {
                  setChecked(new Set());
                  setMoveTarget("");
                }}
              >
                <X className="size-3.5" aria-hidden />
                {words.clearSelection}
              </button>
              <div className="ms-auto flex min-w-64 flex-1 items-center gap-2 sm:flex-none">
                <FolderInput className="text-muted-foreground size-4 shrink-0" aria-hidden />
                <select
                  aria-label={words.moveTo}
                  className="border-input bg-background h-9 min-w-0 flex-1 rounded-md border px-2 text-sm sm:w-72"
                  value={moveTarget}
                  onChange={(e) => setMoveTarget(e.target.value)}
                >
                  <option value="">{words.moveToPlaceholder}</option>
                  <SubcategoryOptions locale={locale} tree={tree} keep={null} />
                </select>
                <Button
                  type="button"
                  size="sm"
                  className="h-9"
                  disabled={busy || !moveTarget}
                  onClick={() => void move()}
                >
                  {fill(words.moveCount, { count: checked.size })}
                </Button>
              </div>
            </div>
          ) : null}
          {visible.length === 0 ? (
            <p className="text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm">
              {items.length === 0 ? copy.empty : words.noItems}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <div className="bg-muted/30 text-muted-foreground flex items-center justify-between border-b px-3 py-2 text-xs">
                <span>
                  {selected === "all" && !query.trim()
                    ? words.allItems
                    : selectedSub
                      ? inLanguage(locale, selectedSub.sub.nameAr, selectedSub.sub.nameEn)
                      : selectedCategory
                        ? inLanguage(locale, selectedCategory.nameAr, selectedCategory.nameEn)
                        : words.allItems}
                </span>
                <span className="tabular-nums">{fill(words.itemCount, { count: visible.length })}</span>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    {canEdit ? <th className="w-8 px-2 py-2" /> : null}
                    <th className="px-2 py-2 text-start font-medium">{copy.code}</th>
                    <th className="px-2 py-2 text-start font-medium">{copy.description}</th>
                    <th className="px-2 py-2 text-start font-medium">{copy.unit}</th>
                    {showOutput ? <th className="px-2 py-2 text-end font-medium">{copy.outputPerDay}</th> : null}
                    {showCost ? <th className="px-2 py-2 text-end font-medium">{copy.directCost}</th> : null}
                    {canEdit ? <th className="w-20 px-2 py-2" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item) => {
                    const place = item.subcategoryId ? subById.get(item.subcategoryId) : null;
                    const other = otherLanguage(locale, item.descriptionAr, item.descriptionEn);
                    return (
                      <tr key={item.id} className="group hover:bg-muted/40 border-t align-top">
                        {canEdit ? (
                          <td className="px-2 py-2">
                            <input
                              type="checkbox"
                              aria-label={fill(words.select, { code: item.code })}
                              checked={checked.has(item.id)}
                              onChange={(e) =>
                                setChecked((current) => {
                                  const next = new Set(current);
                                  if (e.target.checked) next.add(item.id);
                                  else next.delete(item.id);
                                  return next;
                                })
                              }
                            />
                          </td>
                        ) : null}
                        <td className="text-muted-foreground px-2 py-2.5 font-mono text-xs whitespace-nowrap" dir="ltr">
                          {item.code}
                        </td>
                        <td className="min-w-64 px-2 py-2.5">
                          <div className="leading-snug" dir="auto">
                            {itemDescription(locale, item)}
                          </div>
                          {other ? (
                            <div className="text-muted-foreground text-xs" dir="auto">
                              {other}
                            </div>
                          ) : null}
                          {place && !selectedSub ? (
                            <div className="text-muted-foreground/80 mt-0.5 text-xs">
                              {inLanguage(locale, place.sub.nameAr, place.sub.nameEn)}
                              {place.sub.csiCode ? (
                                <>
                                  {" · "}
                                  <bdi dir="ltr" className="font-mono">
                                    {place.sub.csiCode}
                                  </bdi>
                                </>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-2 py-2.5">
                          {item.unit ? (
                            <span className="bg-muted rounded px-1.5 py-0.5 text-xs whitespace-nowrap" dir="auto">
                              {unitLabel(item.unit, locale)}
                            </span>
                          ) : null}
                        </td>
                        {showOutput ? (
                          <td className="px-2 py-2.5 text-end tabular-nums">{plain(item.outputPerDay, locale)}</td>
                        ) : null}
                        {showCost ? (
                          <td className="px-2 py-2.5 text-end font-semibold tabular-nums">
                            {money(item.cost?.total ?? null, locale)}
                          </td>
                        ) : null}
                        {canEdit ? (
                          <td className="px-2 py-1.5">
                            <div className="flex justify-end gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="size-8"
                                title={copy.edit}
                                aria-label={`${copy.edit} ${item.code}`}
                                disabled={busy}
                                onClick={() => setEditing(item.id)}
                              >
                                <Pencil className="size-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="text-destructive hover:text-destructive size-8"
                                title={copy.remove}
                                aria-label={`${copy.remove} ${item.code}`}
                                disabled={busy}
                                onClick={() => void remove(item)}
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
