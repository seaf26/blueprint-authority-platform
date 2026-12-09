import { isSignatureImage } from "@/lib/signature/signature-image";

/**
 * The signer's own transparent signature (owner request 2026-12-09), placed above their line on a printed form.
 * Keeps the same height when there is none, so every line stays level.
 */
export function SignatureImage({ image }: { image: string | null }) {
  return (
    <span className="form-sign-image" aria-hidden={isSignatureImage(image) ? undefined : true}>
      {isSignatureImage(image) ? (
        // biome-ignore lint/performance/noImgElement: printed data URL, not a page asset.
        <img src={image} alt="" />
      ) : null}
    </span>
  );
}
