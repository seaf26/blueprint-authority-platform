"use client";

import { type FormEvent, useId, useState } from "react";

import Link from "next/link";

import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor, minorToInput, parseMoneyToMinor } from "@/lib/i18n/money.mjs";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { plainDigits } from "@/lib/purchasing/offer-math.mjs";
import { percentInput, percentText } from "@/lib/purchasing/order-math.mjs";
import { purchaseOrdersCopy } from "@/lib/purchasing/purchase-orders";
import {
  isPurchasingBook,
  type PurchasingBook,
  purchasingCopy,
  purchasingError,
  type Supplier,
  type SupplierInput,
} from "@/lib/purchasing/purchasing";
import { sendPurchasing } from "@/lib/purchasing/send";

type Save = (url: string, method: "POST" | "PUT", body: unknown) => Promise<string | null>;

const countText = (value: number, locale: DashboardLocale) =>
  new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(value);

export function PurchasingWorkspace({ locale, initial }: { locale: DashboardLocale; initial: PurchasingBook }) {
  const copy = purchasingCopy[locale];
  const [book, setBook] = useState(initial);

  /** Saves one change. Null when saved, else the sentence that says what went wrong. */
  const save: Save = async (url, method, body) => {
    const result = await sendPurchasing<PurchasingBook>(url, method, body);
    if (result.ok) {
      setBook(result.data);
      return null;
    }
    if (result.status === 409) {
      const response = await fetch("/api/company/purchasing", { cache: "no-store" }).catch(() => null);
      const fresh = (await response?.json().catch(() => null)) as { data?: unknown } | null;
      if (response?.ok && isPurchasingBook(fresh?.data)) setBook(fresh.data);
    }
    return purchasingError(result.status, result.code, copy);
  };

  return (
    <div className="flex flex-col gap-8" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <PageHeader locale={locale} title={copy.pageTitle} description={copy.intro} />
      <ContractRequests locale={locale} book={book} />
      <Suppliers locale={locale} suppliers={book.suppliers} save={save} />
      <Rules locale={locale} book={book} save={save} />
    </div>
  );
}

function ContractRequests({ locale, book }: { locale: DashboardLocale; book: PurchasingBook }) {
  const copy = purchasingCopy[locale].contracts;
  const pages = {
    "material-requests": copy.open,
    "price-requests": copy.openPrices,
    "purchase-orders": purchaseOrdersCopy[locale].pageTitle,
  };
  return (
    <section className="grid gap-3" aria-labelledby="purchasing-contracts">
      <h2 id="purchasing-contracts" className="text-lg font-semibold">
        {copy.title}
      </h2>
      {book.contracts.length === 0 ? <p className="text-muted-foreground text-sm">{copy.empty}</p> : null}
      <ul className="divide-y border-y empty:hidden">
        {book.contracts.map((contract) => (
          <li key={contract.contractId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="grid min-w-0 gap-1">
              <p className="font-medium">
                <bdi dir="auto">{oneLanguage(contract.project, locale)}</bdi>
              </p>
              <p className="text-muted-foreground">
                {contract.requests === 0
                  ? copy.none
                  : `${interpolate(copy.waiting, { n: countText(contract.waiting, locale) })} · ${interpolate(copy.approved, { n: countText(contract.approved, locale) })}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(["material-requests", "price-requests", "purchase-orders"] as const).map((page) => (
                <Button key={page} asChild size="sm" variant="outline">
                  <Link
                    href={`/dashboard/site/${page}?${new URLSearchParams({ projectId: contract.projectId, contractId: contract.contractId })}`}
                  >
                    {pages[page]}
                  </Link>
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Rules({ locale, book, save }: { locale: DashboardLocale; book: PurchasingBook; save: Save }) {
  const all = purchasingCopy[locale];
  const copy = all.rules;
  const id = useId();
  const { rules } = book;
  const [editing, setEditing] = useState(false);
  const [limit, setLimit] = useState("");
  const [ask, setAsk] = useState("");
  const [vat, setVat] = useState({ materials: "", delivery: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function start() {
    setLimit(rules.buyerLimitMinor === null ? "" : minorToInput(rules.buyerLimitMinor, rules.currency));
    setAsk(String(rules.suppliersToAsk));
    setVat({ materials: rules.vatMaterialsPercent ?? "", delivery: rules.vatDeliveryPercent ?? "" });
    setError(null);
    setEditing(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const typed = plainDigits(limit).trim();
    const buyerLimitMinor = typed === "" ? null : parseMoneyToMinor(typed, rules.currency);
    const suppliersToAsk = Number(plainDigits(ask));
    if (
      (typed !== "" && buyerLimitMinor === null) ||
      !Number.isInteger(suppliersToAsk) ||
      suppliersToAsk < 1 ||
      suppliersToAsk > 10
    ) {
      setError(copy.invalid);
      return;
    }
    const vatMaterialsPercent = percentInput(vat.materials);
    const vatDeliveryPercent = percentInput(vat.delivery);
    if (vatMaterialsPercent === undefined || vatDeliveryPercent === undefined) {
      setError(copy.vatInvalid);
      return;
    }
    setBusy(true);
    const problem = await save("/api/company/purchasing/rules", "PUT", {
      rules: { buyerLimitMinor, suppliersToAsk, vatMaterialsPercent, vatDeliveryPercent },
      recordVersion: rules.recordVersion,
    });
    setBusy(false);
    setError(problem);
    if (!problem) setEditing(false);
  }

  const n = countText(rules.suppliersToAsk, locale);
  return (
    <section className="grid gap-3 border-t pt-6" aria-labelledby="purchasing-rules">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="purchasing-rules" className="text-lg font-semibold">
          {copy.title}
        </h2>
        {book.canSetRules && !editing ? (
          <Button type="button" variant="outline" size="sm" onClick={start}>
            {copy.change}
          </Button>
        ) : null}
      </div>
      {editing ? (
        <form onSubmit={submit} noValidate className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
          <div className="grid content-start gap-2">
            <Label htmlFor={`${id}-limit`}>{interpolate(copy.limitLabel, { currency: rules.currency })}</Label>
            <Input
              id={`${id}-limit`}
              inputMode="decimal"
              autoComplete="off"
              aria-describedby={`${id}-hint`}
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
            />
            <p id={`${id}-hint`} className="text-muted-foreground text-sm">
              {copy.limitHint}
            </p>
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor={`${id}-ask`}>{copy.askLabel}</Label>
            <Input
              id={`${id}-ask`}
              inputMode="numeric"
              autoComplete="off"
              value={ask}
              onChange={(event) => setAsk(event.target.value)}
            />
          </div>
          {(["materials", "delivery"] as const).map((part) => (
            <div key={part} className="grid content-start gap-2">
              <Label htmlFor={`${id}-vat-${part}`}>{part === "materials" ? copy.vatMaterials : copy.vatDelivery}</Label>
              <Input
                id={`${id}-vat-${part}`}
                inputMode="decimal"
                autoComplete="off"
                aria-describedby={`${id}-vat-hint`}
                value={vat[part]}
                onChange={(event) => setVat((current) => ({ ...current, [part]: event.target.value }))}
              />
            </div>
          ))}
          <p id={`${id}-vat-hint`} className="text-muted-foreground text-sm sm:col-span-2">
            {copy.vatHint}
          </p>
          {error ? (
            <p role="alert" className="text-destructive text-sm sm:col-span-2">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" disabled={busy}>
              {busy ? all.saving : copy.save}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(false)}>
              {all.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <div className="grid gap-1 text-sm">
          <p>
            {rules.buyerLimitMinor === null
              ? copy.noLimit
              : interpolate(copy.limit, { amount: formatMoneyMinor(rules.buyerLimitMinor, rules.currency, locale) })}
          </p>
          <p>{interpolate(rules.buyerLimitMinor === null ? copy.askNoLimit : copy.ask, { n })}</p>
          <p>
            {rules.vatMaterialsPercent === null && rules.vatDeliveryPercent === null
              ? copy.vatNotSet
              : interpolate(copy.vat, {
                  materials: percentText(rules.vatMaterialsPercent, locale) ?? copy.vatPart,
                  delivery: percentText(rules.vatDeliveryPercent, locale) ?? copy.vatPart,
                })}
          </p>
          <p className="text-muted-foreground">{copy.later}</p>
          {book.canSetRules ? null : <p className="text-muted-foreground">{copy.onlyDirector}</p>}
        </div>
      )}
    </section>
  );
}

function Suppliers({
  locale,
  suppliers,
  save,
}: {
  locale: DashboardLocale;
  suppliers: readonly Supplier[];
  save: Save;
}) {
  const copy = purchasingCopy[locale].suppliers;
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<"new" | string | null>(null);
  const wanted = query.trim().toLowerCase();
  const shown = suppliers.filter((supplier) =>
    `${supplier.name} ${supplier.sells ?? ""}`.toLowerCase().includes(wanted),
  );

  return (
    <section className="grid gap-3 border-t pt-6" aria-labelledby="purchasing-suppliers">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="purchasing-suppliers" className="text-lg font-semibold">
          {copy.title}
        </h2>
        {editing === "new" ? null : (
          <Button type="button" size="sm" onClick={() => setEditing("new")}>
            {copy.add}
          </Button>
        )}
      </div>
      {editing === "new" ? <SupplierForm locale={locale} save={save} onClose={() => setEditing(null)} /> : null}
      {suppliers.length > 5 ? (
        <Input
          type="search"
          className="max-w-md"
          aria-label={copy.find}
          placeholder={copy.find}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      ) : null}
      {shown.length === 0 ? (
        <p className="text-muted-foreground text-sm">{suppliers.length === 0 ? copy.empty : copy.none}</p>
      ) : (
        <ul className="divide-y border-y">
          {shown.map((supplier) => (
            <li key={supplier.id} className="py-4">
              {editing === supplier.id ? (
                <SupplierForm locale={locale} supplier={supplier} save={save} onClose={() => setEditing(null)} />
              ) : (
                <SupplierRow locale={locale} supplier={supplier} onEdit={() => setEditing(supplier.id)} />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SupplierRow({
  locale,
  supplier,
  onEdit,
}: {
  locale: DashboardLocale;
  supplier: Supplier;
  onEdit: () => void;
}) {
  const copy = purchasingCopy[locale].suppliers;
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
      <div className="grid min-w-0 flex-1 basis-64 gap-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <bdi dir="auto">{supplier.name}</bdi>
          {supplier.active ? null : <Badge variant="outline">{copy.inactive}</Badge>}
        </p>
        {supplier.sells ? (
          <p>
            <bdi dir="auto">{supplier.sells}</bdi>
          </p>
        ) : null}
        <p className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
          {supplier.contactName ? <bdi dir="auto">{supplier.contactName}</bdi> : null}
          {supplier.phone ? <bdi dir="ltr">{supplier.phone}</bdi> : null}
          {supplier.email ? (
            <bdi dir="ltr" className="break-all">
              {supplier.email}
            </bdi>
          ) : null}
          {supplier.paymentDays === null ? null : (
            <span>{interpolate(copy.payIn, { n: countText(supplier.paymentDays, locale) })}</span>
          )}
        </p>
        {supplier.notes ? (
          <p className="text-muted-foreground whitespace-pre-line">
            <bdi dir="auto">{supplier.notes}</bdi>
          </p>
        ) : null}
      </div>
      <Button type="button" size="sm" variant="outline" onClick={onEdit} aria-label={`${copy.edit}: ${supplier.name}`}>
        {copy.edit}
      </Button>
    </div>
  );
}

const TEXT_FIELDS = [
  { key: "sells", max: 300, dir: "auto", type: "text" },
  { key: "contactName", max: 120, dir: "auto", type: "text" },
  { key: "phone", max: 40, dir: "ltr", type: "tel" },
  { key: "email", max: 255, dir: "ltr", type: "email" },
  { key: "taxRegistrationNumber", max: 40, dir: "ltr", type: "text" },
] as const;

function SupplierForm({
  locale,
  supplier,
  save,
  onClose,
}: {
  locale: DashboardLocale;
  supplier?: Supplier;
  save: Save;
  onClose: () => void;
}) {
  const all = purchasingCopy[locale];
  const copy = all.suppliers;
  const id = useId();
  const [name, setName] = useState(supplier?.name ?? "");
  const [texts, setTexts] = useState({
    sells: supplier?.sells ?? "",
    contactName: supplier?.contactName ?? "",
    phone: supplier?.phone ?? "",
    email: supplier?.email ?? "",
    taxRegistrationNumber: supplier?.taxRegistrationNumber ?? "",
  });
  const [days, setDays] = useState(supplier?.paymentDays?.toString() ?? "");
  const [notes, setNotes] = useState(supplier?.notes ?? "");
  const [active, setActive] = useState(supplier?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const labels = { ...copy, taxRegistrationNumber: copy.tax };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const typedDays = plainDigits(days).trim();
    const paymentDays = typedDays === "" ? null : Number(typedDays);
    const email = texts.email.trim();
    if (
      !name.trim() ||
      (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
      (paymentDays !== null && (!/^\d+$/.test(typedDays) || paymentDays > 365))
    ) {
      setError(copy.invalid);
      return;
    }
    const input: SupplierInput = {
      name: name.trim(),
      sells: texts.sells.trim() || null,
      contactName: texts.contactName.trim() || null,
      phone: texts.phone.trim() || null,
      email: email || null,
      paymentDays,
      taxRegistrationNumber: texts.taxRegistrationNumber.trim() || null,
      notes: notes.trim() || null,
      active,
    };
    setBusy(true);
    const url = "/api/company/purchasing/suppliers";
    const problem = supplier
      ? await save(`${url}/${supplier.id}`, "PUT", { supplier: input, recordVersion: supplier.recordVersion })
      : await save(url, "POST", { supplier: input, recordVersion: 0 });
    setBusy(false);
    setError(problem);
    if (!problem) onClose();
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
      <h3 className="font-semibold sm:col-span-2">{supplier ? copy.changeTitle : copy.addTitle}</h3>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>{copy.name}</Label>
        <Input
          id={`${id}-name`}
          dir="auto"
          maxLength={160}
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      {TEXT_FIELDS.map((field) => (
        <div key={field.key} className="grid gap-2">
          <Label htmlFor={`${id}-${field.key}`}>{labels[field.key]}</Label>
          <Input
            id={`${id}-${field.key}`}
            type={field.type}
            dir={field.dir}
            maxLength={field.max}
            autoComplete="off"
            placeholder={field.key === "sells" ? copy.sellsHint : undefined}
            className="rtl:text-right"
            value={texts[field.key]}
            onChange={(event) => setTexts((current) => ({ ...current, [field.key]: event.target.value }))}
          />
        </div>
      ))}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-days`}>{copy.paymentDays}</Label>
        <Input
          id={`${id}-days`}
          inputMode="numeric"
          autoComplete="off"
          value={days}
          onChange={(event) => setDays(event.target.value)}
        />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor={`${id}-notes`}>{copy.notes}</Label>
        <Textarea
          id={`${id}-notes`}
          dir="auto"
          maxLength={1000}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input
          type="checkbox"
          className="size-4"
          checked={active}
          onChange={(event) => setActive(event.target.checked)}
        />
        {copy.active}
      </label>
      {error ? (
        <p role="alert" className="text-destructive text-sm sm:col-span-2">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" disabled={busy}>
          {busy ? all.saving : copy.save}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          {all.cancel}
        </Button>
      </div>
    </form>
  );
}
