"use client";

import { type ComponentProps, type DragEvent, type Ref, useCallback, useEffect, useRef, useState } from "react";

import { cn } from "cn";
import { FileArchive, File as FileIcon, FileImage, FileSpreadsheet, FileText, Upload, X } from "lucide-react";

import { fileDropCopy } from "@/lib/i18n/file-drop-copy";
import { useDocumentLocale } from "@/lib/i18n/use-document-locale";

/**
 * The one upload box for the whole app (owner request 17 Dec 2026): a dashed box to drop files on or
 * click to browse, then the chosen files listed with their type, size and a remove button.
 *
 * It wraps the real <input type="file"> and passes every prop to it (name, id, accept, multiple,
 * required, disabled, onChange, ref), so each form keeps reading the input, FormData and its own
 * upload code exactly as before. A drop or a removal sets the input's files and fires its "change"
 * event, the same as picking a file.
 */
type FileDropInputProps = Omit<ComponentProps<"input">, "type"> & { type?: "file"; ref?: Ref<HTMLInputElement> };

function allowed(accept: string | undefined, file: File) {
  const rules = (accept ?? "")
    .split(",")
    .map((rule) => rule.trim().toLowerCase())
    .filter(Boolean);
  if (rules.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return rules.some((rule) => {
    if (rule.startsWith(".")) return name.endsWith(rule);
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

/** "application/pdf,.dwg,image/*" → "PDF, DWG, images". */
function acceptText(accept: string | undefined, locale: "en" | "ar") {
  const seen = new Set<string>();
  for (const raw of (accept ?? "").split(",")) {
    const rule = raw.trim().toLowerCase();
    if (!rule) continue;
    if (rule === "image/*") seen.add(locale === "ar" ? "صور" : "images");
    else if (rule === "video/*") seen.add(locale === "ar" ? "فيديو" : "video");
    else if (rule === "audio/*") seen.add(locale === "ar" ? "صوت" : "audio");
    else if (rule.startsWith(".")) seen.add(rule.slice(1).toUpperCase());
    else if (rule.includes("pdf")) seen.add("PDF");
    else if (rule.includes("csv")) seen.add("CSV");
    else if (rule.includes("jpeg")) seen.add("JPG");
    else if (rule.includes("png")) seen.add("PNG");
  }
  if (seen.has("JPEG")) seen.delete("JPEG");
  return [...seen].join(", ");
}

function kindOf(file: File) {
  const extension = file.name.includes(".") ? (file.name.split(".").pop()?.toUpperCase() ?? "") : "";
  if (file.type.startsWith("image/")) return { label: extension || "IMG", Icon: FileImage };
  if (["XLS", "XLSX", "CSV"].includes(extension)) return { label: extension, Icon: FileSpreadsheet };
  if (["ZIP", "RAR", "7Z"].includes(extension)) return { label: extension, Icon: FileArchive };
  if (["PDF", "DOC", "DOCX", "TXT"].includes(extension)) return { label: extension, Icon: FileText };
  return { label: extension || "FILE", Icon: FileIcon };
}

function sizeText(bytes: number, locale: "en" | "ar") {
  const units = locale === "ar" ? ["بايت", "ك.ب", "م.ب", "ج.ب"] : ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(value);
  return `${number} ${units[unit]}`;
}

export function FileDropInput({ className, ref, accept, multiple, disabled, type: _type, ...props }: FileDropInputProps) {
  const locale = useDocumentLocale();
  const words = fileDropCopy[locale];
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const setRefs = useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) (ref as { current: HTMLInputElement | null }).current = node;
    },
    [ref],
  );

  // Follow the input itself, so picks, drops, removals and a form reset all show in the list.
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const sync = () => setFiles(Array.from(input.files ?? []));
    const afterReset = () => window.setTimeout(sync, 0);
    sync();
    input.addEventListener("change", sync);
    input.form?.addEventListener("reset", afterReset);
    return () => {
      input.removeEventListener("change", sync);
      input.form?.removeEventListener("reset", afterReset);
    };
  }, []);

  function put(next: File[]) {
    const input = inputRef.current;
    if (!input) return;
    const transfer = new DataTransfer();
    for (const file of next) transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const dropped = Array.from(event.dataTransfer.files);
    const good = dropped.filter((file) => allowed(accept, file));
    const bad = dropped.find((file) => !allowed(accept, file));
    setRefused(bad ? words.wrongType.replace("{name}", bad.name) : null);
    if (good.length === 0) return;
    put(multiple ? [...files, ...good] : good.slice(0, 1));
  }

  const types = acceptText(accept, locale);
  const hint = types ? words.allowed.replace("{types}", types) : words.anyType;
  let title = multiple ? words.dropMany : words.dropOne;
  if (dragging) title = words.dropping;

  return (
    <div className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2", className)} data-slot="file-drop">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: only takes dropped files; the real file input inside stays the keyboard and screen-reader control. A div, not a label, because some forms already wrap the upload in their own label. */}
      <div
        className={cn(
          "relative flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-5 text-center transition-colors",
          dragging ? "border-primary bg-primary/5" : "border-input hover:bg-muted/40",
          disabled ? "pointer-events-none opacity-50" : "cursor-pointer",
        )}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <span className="bg-muted flex size-9 items-center justify-center rounded-full" aria-hidden>
          <Upload className="size-4" />
        </span>
        <span className="text-sm font-medium">{title}</span>
        <span className="text-muted-foreground text-xs">{hint}</span>
        <input
          {...props}
          ref={setRefs}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          // The invisible input covers the whole box, so a click anywhere opens the file chooser.
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
      {refused ? (
        <p className="text-destructive text-xs" role="alert">
          {refused}
        </p>
      ) : null}
      {files.length > 0 ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
          <ul className="divide-y rounded-lg border">
            {files.map((file, index) => {
              const { label, Icon } = kindOf(file);
              return (
                <li
                  key={`${file.name}-${file.size}-${file.lastModified}`}
                  className="flex min-w-0 items-center gap-3 px-3 py-2 text-sm"
                >
                  <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-medium" dir="auto" title={file.name}>
                    {file.name}
                  </span>
                  <span className="bg-muted rounded px-1.5 py-0.5 text-[11px] font-medium">{label}</span>
                  <span className="text-muted-foreground w-16 shrink-0 text-end text-xs tabular-nums">
                    {sizeText(file.size, locale)}
                  </span>
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground rounded p-1 disabled:opacity-50"
                    aria-label={words.remove.replace("{name}", file.name)}
                    disabled={disabled}
                    onClick={() => put(files.filter((_, at) => at !== index))}
                  >
                    <X className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
          {multiple && files.length > 1 ? (
            <div className="text-muted-foreground flex items-center justify-between text-xs">
              <span>{words.chosenMany.replace("{count}", String(files.length))}</span>
              <button
                type="button"
                className="hover:text-foreground underline-offset-2 hover:underline"
                disabled={disabled}
                onClick={() => put([])}
              >
                {words.removeAll}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
