import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner, 10 Dec 2026: "Better in-app viewer" for PDF and picture drawings, and "Ask for DWG uploads".
const folder = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/",
  import.meta.url,
);
const read = (file) => readFile(new URL(file, folder), "utf8");
const copyFile = new URL("../src/lib/i18n/drawing-workspace-copy.ts", import.meta.url);

test("PDF and picture drawings open in the in-app viewer, with the browser's view as fallback", async () => {
  const [viewer, preview] = await Promise.all([read("design-sheet-viewer.tsx"), read("evidence-preview.tsx")]);
  // Drawn on this device by pdf.js; nothing is sent to Autodesk and no script in the file runs.
  assert.match(viewer, /import\("pdfjs-dist\/legacy\/build\/pdf\.mjs"\)/);
  assert.match(viewer, /getDocument\(\{ data: source\.bytes\.slice\(\), enableXfa: false \}\)/);
  assert.doesNotMatch(viewer, /fetch\(/);
  // Zoom: buttons, Ctrl + wheel, two fingers, double-click; within the shared 1x to 8x limits.
  assert.match(viewer, /clampZoom/);
  assert.match(viewer, /event\.ctrlKey/);
  assert.match(viewer, /pointers\.current\.size === 2/);
  assert.match(viewer, /onDoubleClick=/);
  // Only the newest redraw paints, after the previous pdf.js drawing has stopped.
  assert.match(viewer, /mine !== drawing\.current/);
  assert.match(viewer, /previous\.cancel\(\);\s*await previous\.promise/);
  // Full screen leaves with Escape; the drawing area scrolls left to right in both languages.
  assert.match(viewer, /event\.key === "Escape"/);
  assert.match(viewer, /dir="ltr"/);
  // The preview uses it for PDFs and images, keeping the browser's own view if this device cannot draw the file.
  assert.match(preview, /<DesignSheetViewer[\s\S]*?source=\{preview\.sheet\}[\s\S]*?fallback=\{\s*<iframe/);
  assert.match(preview, /sheet: \{ kind: "image", url \}/);
});

test("the revision upload asks for the DWG or DXF and still accepts a PDF", async () => {
  const [form, copy] = await Promise.all([read("evidence-upload-form.tsx"), readFile(copyFile, "utf8")]);
  assert.match(form, /if \(\/\\\.\(dwg\|dxf\)\$\/i\.test\(name\)\) return "cad";/);
  assert.match(form, /if \(\/\\\.pdf\$\/i\.test\(name\)\) return "pdf";/);
  assert.match(form, /uploadCopy\.askCad/);
  assert.match(form, /aria-describedby=\{`evidence-file-hint-\$\{revisionId\}`\}/);
  // Asked, not required: the file field has no type limit.
  assert.doesNotMatch(form, /accept=/);
  assert.match(copy, /askCad:\s*"Please upload the drawing's DWG or DXF file/);
  assert.match(copy, /askCad:\s*"يُرجى رفع ملف اللوحة بصيغة DWG أو DXF/);
  assert.match(copy, /pdfChosen:\s*"This is a PDF, so reviewers will see a picture only/);
  assert.match(copy, /pdfChosen:\s*"هذا ملف PDF/);
  assert.match(copy, /zoomIn: "Zoom in"/);
  assert.match(copy, /zoomIn: "تكبير"/);
});

test("a DWG or DXF shows the download and the drawing viewer button, not a 'cannot be previewed' box", async () => {
  const [workspace, preview] = await Promise.all([read("drawing-workspace.tsx"), read("evidence-preview.tsx")]);
  assert.match(workspace, /downloadOnly=\{revision\.viewerAvailable === true\}/);
  assert.match(preview, /if \(autoOpen && !downloadOnly\) void loadPreview\(\);/);
  assert.match(preview, /\{preview && !downloadOnly \? \(/);
  // The drawing viewer stays one press away: its first opening may start a paid Autodesk conversion.
  assert.doesNotMatch(workspace, /<DesignRevisionDrawingViewer[^>]*autoOpen/);
});
