// Spec 382: how far a purchase order is, and the same total the API makes, so the change form can say what will happen
// before it is saved. The API always decides. Money is whole piastres, before tax. No tax rate is ever written here.
import { quantityInput, thousandths } from "./material-need.mjs";
import { lineAmount, plainDigits } from "./offer-math.mjs";

/** The one word for where an order is now. */
export function orderStage(order, today) {
  if (order.status === "cancelled" || order.status === "closed") return order.status;
  if (order.open) return order.open.state === "ready" ? "to-send" : order.open.state;
  if (order.complete) return "complete";
  if (order.sent && order.sent.deliverBy < today) return "late";
  return order.deliveries > 0 ? "part" : "sent";
}

const GROUPS = {
  "to-send": "act",
  "waiting-director": "act",
  "sent-back": "act",
  late: "coming",
  part: "coming",
  sent: "coming",
  complete: "done",
  closed: "done",
  cancelled: "cancelled",
};
export const orderGroup = (order, today) => GROUPS[orderStage(order, today)];

/** A typed quantity as plain text. Zero is allowed here: it leaves a material out of the order. */
export function orderQuantity(text) {
  return /^\s*[0٠۰]+([.٫][0٠۰]{1,3})?\s*$/.test(text) ? "0" : quantityInput(text);
}

/** Total with delivery, or null while something is missing or nothing is ordered. */
export function orderTotal(lines, deliveryMinor) {
  if (deliveryMinor === null || lines.some((line) => line.quantity === null || line.unitPriceMinor === null))
    return null;
  if (lines.every((line) => thousandths(line.quantity) === 0)) return null;
  const total = lines.reduce((sum, line) => sum + lineAmount(line.quantity, line.unitPriceMinor), deliveryMinor);
  return Number.isSafeInteger(total) ? total : null;
}

/** What VAT line to show: "not set", one rate, or one for the materials and one for the delivery. */
export function vatShape(version) {
  const { materialsPercent, deliveryPercent, amountMinor } = version.vat;
  if (amountMinor === null) return "not-set";
  return version.deliveryMinor === 0 || materialsPercent === deliveryPercent ? "one" : "two";
}

/** A typed percentage as plain text, null when the box is empty, undefined when it is not 0 to 100. */
export function percentInput(text) {
  const plain = plainDigits(text).replace(/%|٪/g, "").trim();
  if (plain === "") return null;
  return /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/.test(plain) ? plain : undefined;
}

/** "8.25" as "8.25%" in the reader's digits; null stays null. */
export function percentText(percent, locale) {
  if (percent === null) return null;
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    style: "percent",
    maximumFractionDigits: 2,
  }).format(Number(percent) / 100);
}
