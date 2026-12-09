/**
 * Signature image helpers (owner request 2026-12-09). Everything runs in the person's browser: a photo or scan of a
 * signature has its paper background made transparent, the ink is cropped and scaled, and the result is a PNG the
 * person reviews before accepting. Nothing is sent anywhere until they press Accept.
 */

export const SIGNATURE_MAX_WIDTH = 900;
export const SIGNATURE_MAX_HEIGHT = 300;
const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;

/** Only our own PNG data URLs are ever put in an <img> on a printed form. */
export function isSignatureImage(value: unknown): value is string {
  return typeof value === "string" && value.length < 400_000 && PNG_DATA_URL.test(value);
}

type Rgb = [number, number, number];

/** The paper colour: the median of the pixels along the image's four edges. */
export function backgroundColour(data: Uint8ClampedArray, width: number, height: number): Rgb {
  const reds: number[] = [];
  const greens: number[] = [];
  const blues: number[] = [];
  const sample = (x: number, y: number) => {
    const at = (y * width + x) * 4;
    if (data[at + 3] < 16) return;
    reds.push(data[at]);
    greens.push(data[at + 1]);
    blues.push(data[at + 2]);
  };
  const stepX = Math.max(1, Math.floor(width / 200));
  const stepY = Math.max(1, Math.floor(height / 200));
  for (let x = 0; x < width; x += stepX) {
    sample(x, 0);
    sample(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    sample(0, y);
    sample(width - 1, y);
  }
  const median = (values: number[]) => {
    if (values.length === 0) return 255;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  return [median(reds), median(greens), median(blues)];
}

/** True when the image already has a see-through background (most edge pixels are transparent). */
export function hasTransparentBackground(data: Uint8ClampedArray, width: number, height: number): boolean {
  let edge = 0;
  let clear = 0;
  for (let x = 0; x < width; x += 1) {
    for (const y of [0, height - 1]) {
      edge += 1;
      if (data[(y * width + x) * 4 + 3] < 16) clear += 1;
    }
  }
  return edge > 0 && clear / edge > 0.9;
}

/**
 * Makes pixels close to the paper colour transparent. strength 0-100: higher removes more (also faint shadows).
 * Pixels between "paper" and "ink" fade smoothly so the strokes keep soft edges. Ink can optionally be darkened to a
 * single pen colour so a grey photo prints crisp.
 */
export function removeBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number,
  ink: Rgb | null,
): void {
  const paper = backgroundColour(data, width, height);
  const paperLight = (paper[0] + paper[1] + paper[2]) / 3;
  const cut = 10 + strength * 1.6; // distance under which a pixel counts as paper
  const band = 40; // fade band above that
  for (let at = 0; at < data.length; at += 4) {
    const dr = data[at] - paper[0];
    const dg = data[at + 1] - paper[1];
    const db = data[at + 2] - paper[2];
    const distance = Math.sqrt(dr * dr + dg * dg + db * db);
    const light = (data[at] + data[at + 1] + data[at + 2]) / 3;
    // Anything lighter than the paper is paper too (glare, bright spots).
    const keep = light > paperLight ? 0 : Math.min(1, Math.max(0, (distance - cut) / band));
    data[at + 3] = Math.round(data[at + 3] * keep);
    if (ink && keep > 0) {
      data[at] = ink[0];
      data[at + 1] = ink[1];
      data[at + 2] = ink[2];
    }
  }
}

/** The smallest box around the visible ink, with a small margin; null when nothing is drawn. */
export function inkBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): { x: number; y: number; w: number; h: number } | null {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 24) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return null;
  const margin = 6;
  const x = Math.max(0, left - margin);
  const y = Math.max(0, top - margin);
  return { x, y, w: Math.min(width, right + margin + 1) - x, h: Math.min(height, bottom + margin + 1) - y };
}

/**
 * Crops a canvas to its ink, scales it to fit the signature size and returns a transparent PNG data URL, or null
 * when there is no ink (or the result would be too small to read).
 */
export function exportSignature(source: HTMLCanvasElement): string | null {
  const context = source.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  const pixels = context.getImageData(0, 0, source.width, source.height);
  const box = inkBounds(pixels.data, source.width, source.height);
  if (!box || box.w < 20 || box.h < 8) return null;
  const scale = Math.min(1, SIGNATURE_MAX_WIDTH / box.w, SIGNATURE_MAX_HEIGHT / box.h);
  const out = document.createElement("canvas");
  out.width = Math.max(40, Math.round(box.w * scale));
  out.height = Math.max(16, Math.round(box.h * scale));
  const target = out.getContext("2d");
  if (!target) return null;
  target.imageSmoothingQuality = "high";
  target.drawImage(source, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

export const signatureCopy = {
  en: {
    title: "My signature",
    description:
      "Your signature prints on the paper forms, on the line of every step you do (sent, answered or closed). It is a picture on printouts only. It does not replace the in-app confirmation.",
    saved: "Saved signature",
    none: "You have no signature yet.",
    draw: "Draw",
    upload: "Upload a photo or scan",
    drawHint: "Sign inside the box with your mouse, finger or pen.",
    uploadHint:
      "Sign on white paper with a dark pen, then take a clear, flat photo. The background is removed here in your browser.",
    chooseFile: "Choose image",
    clear: "Clear",
    strength: "Background removal",
    penColour: "Ink colour",
    keepColour: "Keep original",
    black: "Black",
    blue: "Blue",
    alreadyClear: "This image already has a see-through background, so nothing was removed.",
    review: "Review",
    reviewHint:
      "Check it on the see-through pattern (no box or grey patches should remain) and on paper. If it looks wrong, change the slider or try again.",
    onPaper: "On a printed form",
    accept: "Accept and save",
    remove: "Remove my signature",
    removing: "Removing…",
    saving: "Saving…",
    savedOk: "Your signature is saved.",
    removedOk: "Your signature is removed.",
    empty: "Nothing to save yet: draw or upload your signature first.",
    badFile: "That file could not be read. Use a PNG or JPEG photo.",
    failed: "Saving failed. Reload the page and try again.",
    conflict: "Your signature changed in another window. Reload the page.",
    lineLabel: "Signed in the system by",
  },
  ar: {
    title: "توقيعي",
    description:
      "يُطبع توقيعك على النماذج الورقية في خانة كل خطوة تقوم بها (إرسال أو رد أو إغلاق). هو صورة على المطبوعات فقط ولا يحل محل التأكيد داخل النظام.",
    saved: "التوقيع المحفوظ",
    none: "لا يوجد توقيع محفوظ بعد.",
    draw: "ارسم",
    upload: "ارفع صورة أو مسحاً ضوئياً",
    drawHint: "وقّع داخل المربع بالماوس أو بإصبعك أو بالقلم.",
    uploadHint: "وقّع على ورقة بيضاء بقلم داكن ثم التقط صورة واضحة ومستوية. تتم إزالة الخلفية هنا في متصفحك.",
    chooseFile: "اختر صورة",
    clear: "مسح",
    strength: "إزالة الخلفية",
    penColour: "لون الحبر",
    keepColour: "كما هو",
    black: "أسود",
    blue: "أزرق",
    alreadyClear: "خلفية هذه الصورة شفافة بالفعل، لذلك لم يُحذف شيء.",
    review: "المراجعة",
    reviewHint:
      "تأكد منه على الخلفية الشفافة (لا يجب أن يبقى مربع أو بقع رمادية) وعلى الورق. إن لم يكن جيداً غيّر شريط الإزالة أو أعد المحاولة.",
    onPaper: "على نموذج مطبوع",
    accept: "اعتمد واحفظ",
    remove: "احذف توقيعي",
    removing: "جارٍ الحذف…",
    saving: "جارٍ الحفظ…",
    savedOk: "تم حفظ توقيعك.",
    removedOk: "تم حذف توقيعك.",
    empty: "لا يوجد ما يُحفظ بعد: ارسم توقيعك أو ارفعه أولاً.",
    badFile: "تعذرت قراءة الملف. استخدم صورة PNG أو JPEG.",
    failed: "تعذر الحفظ. أعد تحميل الصفحة وحاول مرة أخرى.",
    conflict: "تغير توقيعك في نافذة أخرى. أعد تحميل الصفحة.",
    lineLabel: "وقّع في النظام",
  },
} as const;
