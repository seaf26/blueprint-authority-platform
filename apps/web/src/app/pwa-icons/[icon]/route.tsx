import { brandIconImage } from "@/lib/pwa/brand-icon-image";
import { PWA_ICON_VARIANTS, type PwaIconName } from "@/lib/pwa/install-config";

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(PWA_ICON_VARIANTS).map((icon) => ({ icon }));
}

/** Home-screen icons listed in `src/app/manifest.ts`. Public, static, no account data. */
export async function GET(_request: Request, { params }: { params: Promise<{ icon: string }> }) {
  const { icon } = await params;
  const variant = PWA_ICON_VARIANTS[icon as PwaIconName];
  if (!variant) return new Response(null, { status: 404 });
  return brandIconImage(variant.size, variant.markScale);
}
