"use client";

import { useEffect, useState } from "react";

/** Spec 348 phase 5: the picture of the marked area that a pin attached to an NCR or RFI form. */
export function PinPicturePreview({ file, caption }: { file: File; caption: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return (
    <figure className="flex flex-col gap-1">
      {url ? (
        // biome-ignore lint/performance/noImgElement: a local picture made on this phone, not a site asset
        <img
          src={url}
          alt=""
          data-testid="pin-picture"
          className="max-h-48 w-auto max-w-full self-start rounded-md border object-contain"
        />
      ) : null}
      <figcaption className="text-muted-foreground text-sm font-normal">{caption}</figcaption>
    </figure>
  );
}
