export function localizeSystemNoticeTitle(title, systemNoticeCode, systemNoticeTitles) {
  if (typeof systemNoticeCode !== "string") return title;

  return systemNoticeTitles[systemNoticeCode] ?? title;
}
