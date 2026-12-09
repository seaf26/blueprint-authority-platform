import { brandIconImage } from "@/lib/pwa/brand-icon-image";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** iPhone/iPad home-screen icon (Safari ignores manifest icons). */
export default function AppleIcon() {
  return brandIconImage(size.width, 0.66);
}
