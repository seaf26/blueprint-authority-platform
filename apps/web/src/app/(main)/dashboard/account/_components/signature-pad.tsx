"use client";

import { type ChangeEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  exportSignature,
  hasTransparentBackground,
  isSignatureImage,
  removeBackground,
  signatureCopy,
} from "@/lib/signature/signature-image";

export type SavedSignature = { image: string | null; record_version: number };

type Mode = "draw" | "upload";
type Ink = "keep" | "black" | "blue";
const INK: Record<Exclude<Ink, "keep">, [number, number, number]> = { black: [17, 17, 17], blue: [20, 45, 140] };
const PAD_WIDTH = 900;
const PAD_HEIGHT = 300;
// Always light: the see-through pattern must show dark ink in dark mode too.
const CHECKER = "repeating-conic-gradient(#d4d4d4 0% 25%, #ffffff 0% 50%) 50% / 16px 16px";

function csrfToken(): string {
  const match = document.cookie.match(/(?:^|;\s*)blueprint-csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

/**
 * The person's own signature (owner request 2026-12-09): draw it, or upload a photo whose paper background is made
 * transparent here in the browser; review the result on a see-through pattern and on paper; then accept to save.
 */
export function SignaturePad({ locale, initial }: { locale: DashboardLocale; initial: SavedSignature | null }) {
  const copy = signatureCopy[locale];
  const [saved, setSaved] = useState<SavedSignature>(initial ?? { image: null, record_version: 0 });
  const [mode, setMode] = useState<Mode>("draw");
  const [preview, setPreview] = useState<string | null>(null);
  const [strength, setStrength] = useState(40);
  const [ink, setInk] = useState<Ink>("keep");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const drawRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const photo = useRef<HTMLImageElement | null>(null);

  // ---- drawing ----
  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };
  const startStroke = (event: PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    last.current = point(event);
  };
  const moveStroke = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    const next = point(event);
    const pressure = event.pressure > 0 && event.pointerType === "pen" ? event.pressure : 0.5;
    context.strokeStyle = ink === "blue" ? "rgb(20 45 140)" : "rgb(17 17 17)";
    context.lineWidth = 2.5 + pressure * 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(last.current.x, last.current.y);
    context.lineTo(next.x, next.y);
    context.stroke();
    last.current = next;
  };
  const endStroke = () => {
    drawing.current = false;
    last.current = null;
    if (drawRef.current) setPreview(exportSignature(drawRef.current));
  };
  const clearPad = () => {
    drawRef.current?.getContext("2d")?.clearRect(0, 0, PAD_WIDTH, PAD_HEIGHT);
    setPreview(null);
    setNote(null);
  };

  // ---- upload: rebuild the cleaned image whenever the photo, slider or ink colour changes ----
  const processPhoto = useCallback(() => {
    const image = photo.current;
    if (!image) return;
    const scale = Math.min(1, 1600 / image.naturalWidth, 800 / image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    if (hasTransparentBackground(pixels.data, canvas.width, canvas.height)) {
      setNote(copy.alreadyClear);
    } else {
      removeBackground(pixels.data, canvas.width, canvas.height, strength, ink === "keep" ? null : INK[ink]);
      context.putImageData(pixels, 0, 0);
      setNote(null);
    }
    setPreview(exportSignature(canvas));
  }, [strength, ink, copy.alreadyClear]);

  useEffect(() => {
    if (mode === "upload") processPhoto();
  }, [mode, processPhoto]);

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 15 * 1024 * 1024) {
      setNote(copy.badFile);
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      photo.current = image;
      URL.revokeObjectURL(url);
      processPhoto();
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setNote(copy.badFile);
    };
    image.src = url;
  };

  // ---- save / remove ----
  const send = async (path: string, method: "PUT" | "POST", body: object, done: string) => {
    setBusy(true);
    setNote(null);
    try {
      const response = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => null)) as {
        status?: string;
        code?: string;
        data?: SavedSignature;
      } | null;
      if (response.ok && payload?.data) {
        setSaved({ image: payload.data.image, record_version: payload.data.record_version });
        setPreview(null);
        photo.current = null;
        drawRef.current?.getContext("2d")?.clearRect(0, 0, PAD_WIDTH, PAD_HEIGHT);
        setNote(done);
      } else {
        setNote(payload?.code === "VERSION_CONFLICT" ? copy.conflict : copy.failed);
      }
    } catch {
      setNote(copy.failed);
    } finally {
      setBusy(false);
    }
  };
  const accept = () => {
    if (!preview) {
      setNote(copy.empty);
      return;
    }
    void send("/api/me/signature", "PUT", { image: preview, record_version: saved.record_version }, copy.savedOk);
  };
  const remove = () =>
    void send("/api/me/signature/remove", "POST", { record_version: saved.record_version }, copy.removedOk);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-4">
        <span className="text-muted-foreground text-sm">{copy.saved}:</span>
        {isSignatureImage(saved.image) ? (
          <>
            <span className="rounded-md border p-2" style={{ background: CHECKER }}>
              {/* biome-ignore lint/performance/noImgElement: a data URL the person made, shown as is. */}
              <img src={saved.image} alt={copy.saved} className="h-14 w-auto" />
            </span>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={remove}>
              {busy ? copy.removing : copy.remove}
            </Button>
          </>
        ) : (
          <span className="text-sm">{copy.none}</span>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="tablist">
        {(["draw", "upload"] as const).map((one) => (
          <Button
            key={one}
            type="button"
            role="tab"
            aria-selected={mode === one}
            variant={mode === one ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setMode(one);
              setPreview(null);
              setNote(null);
            }}
          >
            {copy[one]}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{copy.penColour}:</span>
        {(["keep", "black", "blue"] as const)
          .filter((one) => mode === "upload" || one !== "keep")
          .map((one) => (
            <Button
              key={one}
              type="button"
              size="sm"
              variant={ink === one || (mode === "draw" && one === "black" && ink === "keep") ? "secondary" : "ghost"}
              onClick={() => setInk(one)}
            >
              {one === "keep" ? copy.keepColour : copy[one]}
            </Button>
          ))}
      </div>

      {mode === "draw" ? (
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-sm">{copy.drawHint}</p>
          <canvas
            ref={drawRef}
            width={PAD_WIDTH}
            height={PAD_HEIGHT}
            aria-label={copy.drawHint}
            className="w-full max-w-2xl touch-none rounded-md border bg-white"
            style={{ aspectRatio: `${PAD_WIDTH} / ${PAD_HEIGHT}`, cursor: "crosshair" }}
            onPointerDown={startStroke}
            onPointerMove={moveStroke}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
          />
          <div>
            <Button type="button" variant="outline" size="sm" onClick={clearPad}>
              {copy.clear}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-sm">{copy.uploadHint}</p>
          <label className="w-fit">
            <span className="sr-only">{copy.chooseFile}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={chooseFile}
              className="text-sm file:me-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5"
            />
          </label>
          <label className="flex max-w-md flex-col gap-1 text-sm" htmlFor="signature-strength">
            {copy.strength}: {strength}
            <input
              id="signature-strength"
              type="range"
              min={0}
              max={100}
              value={strength}
              onChange={(event) => setStrength(Number(event.target.value))}
            />
          </label>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <strong className="text-sm">{copy.review}</strong>
        <p className="text-muted-foreground text-sm">{copy.reviewHint}</p>
        <div className="flex flex-wrap gap-4">
          <div
            className="flex h-32 w-72 items-center justify-center rounded-md border p-2"
            style={{ background: CHECKER }}
          >
            {preview ? (
              // biome-ignore lint/performance/noImgElement: a data URL made in this browser.
              <img src={preview} alt={copy.review} className="max-h-full max-w-full" />
            ) : null}
          </div>
          <div className="flex h-32 w-72 flex-col justify-end rounded-md border bg-white p-3 text-black">
            {preview ? (
              // biome-ignore lint/performance/noImgElement: a data URL made in this browser.
              <img src={preview} alt={copy.onPaper} className="mx-auto max-h-14 max-w-full" />
            ) : null}
            <span className="border-black border-t pt-1 text-center text-[11px]">{copy.onPaper}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={busy || !preview} onClick={accept}>
          {busy ? copy.saving : copy.accept}
        </Button>
        {note ? (
          <p className="text-sm" role="status">
            {note}
          </p>
        ) : null}
      </div>
    </div>
  );
}
