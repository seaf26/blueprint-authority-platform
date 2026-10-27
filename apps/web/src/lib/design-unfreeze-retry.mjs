export function unfreezeIntent({ projectId, discipline, recordId, businessVersion, concurrencyVersion, reason }) {
  return JSON.stringify({ projectId, discipline, recordId, businessVersion, concurrencyVersion, reason });
}

export function commandForUnfreezeIntent(current, intent, createCommandId = () => crypto.randomUUID()) {
  return current?.intent === intent ? current : { intent, commandId: createCommandId() };
}

export function isTerminalUnfreezeResponse(status) {
  return status >= 200 && status < 500;
}
