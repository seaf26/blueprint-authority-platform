import type { DashboardLocale } from "./dashboard-locale";

/** Words for the view-only Excel viewer (owner request 17 Dec 2026). */
export const spreadsheetPreviewCopy = {
  en: {
    sheets: "Sheets",
    viewOnly: "View only. Download the file to change it in Excel.",
    cutRows: "Showing the first {shown} of {total} rows. Download the file to see the rest.",
    cutColumns: "Showing the first {shown} of {total} columns. Download the file to see the rest.",
    emptySheet: "This sheet is empty.",
    oldExcel:
      "This is an old Excel file (.xls) and can't be shown here. Download it, or save it as .xlsx and upload it again.",
    notReadable: "This file can't be shown here. Download it to open it.",
    tableLabel: "Sheet {name}",
  },
  ar: {
    sheets: "الأوراق",
    viewOnly: "للعرض فقط. نزّل الملف لتعديله في Excel.",
    cutRows: "يظهر أول {shown} من {total} صفًا. نزّل الملف لرؤية الباقي.",
    cutColumns: "يظهر أول {shown} من {total} عمودًا. نزّل الملف لرؤية الباقي.",
    emptySheet: "هذه الورقة فارغة.",
    oldExcel: "هذا ملف Excel قديم (‎.xls) ولا يمكن عرضه هنا. نزّله، أو احفظه بصيغة ‎.xlsx وارفعه من جديد.",
    notReadable: "لا يمكن عرض هذا الملف هنا. نزّله لفتحه.",
    tableLabel: "ورقة {name}",
  },
} satisfies Record<DashboardLocale, Record<string, string>>;

export type SpreadsheetPreviewCopy = (typeof spreadsheetPreviewCopy)["en"];
