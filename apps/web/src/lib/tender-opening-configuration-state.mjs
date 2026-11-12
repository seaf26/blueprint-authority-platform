export function tenderOpeningConfigurationFingerprint(draft) {
  return JSON.stringify({
    memberAccountIds: [...draft.memberAccountIds].sort(),
    chairAccountId: draft.chairAccountId,
    openingAt: draft.openingAt,
    requiredAttendance: Number(draft.requiredAttendance),
  });
}
