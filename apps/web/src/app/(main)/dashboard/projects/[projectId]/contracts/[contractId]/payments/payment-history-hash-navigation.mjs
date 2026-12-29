const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PAYMENT_HISTORY_TARGET = new RegExp(`^(?:ipc-(?:claim|owner-dispute|payment)|variation-(?:order|payment)|payment)-${UUID}$`, "i");

/**
 * Resolve only the fixed payment history fragment formats used by project
 * notices. Async history panels can add the card after the browser's first
 * fragment lookup, so observe until that exact card is rendered.
 */
export function observePaymentHistoryHash(targetWindow = window, targetDocument = document) {
  const targetId = targetWindow.location.hash.slice(1);
  if (!PAYMENT_HISTORY_TARGET.test(targetId)) return () => undefined;

  let observer;
  const resolve = () => {
    const target = targetDocument.getElementById(targetId);
    if (!target) return;

    observer.disconnect();
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  };

  observer = new targetWindow.MutationObserver(resolve);
  observer.observe(targetDocument.body, { childList: true, subtree: true });
  resolve();

  return () => observer.disconnect();
}
