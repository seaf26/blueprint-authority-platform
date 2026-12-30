// Spec 383: the sums of one delivery, so the gate sees at once what is missing or too much. The API decides again.
// Quantities are whole thousandths, so nothing is lost to rounding.
import { thousandths } from "./material-need.mjs";
import { orderQuantity } from "./order-math.mjs";

const text = (value) => {
  const part = String(value % 1000)
    .padStart(3, "0")
    .replace(/0+$/, "");
  return `${Math.trunc(value / 1000)}${part ? `.${part}` : ""}`;
};

/** A material whose three boxes are all empty is not on this truck. */
export const isOnTruck = (line) => [line.note, line.counted, line.refused].some((value) => value.trim() !== "");

/**
 * What the typed boxes mean for one material. `ready` is false while a box is empty or not a number; the good quantity
 * is what was counted without what was refused at the gate.
 */
export function deliveryLine(line, open) {
  const note = orderQuantity(line.note);
  const counted = orderQuantity(line.counted);
  const refused = line.refused.trim() === "" ? "0" : orderQuantity(line.refused);
  const ready = note !== null && counted !== null && refused !== null && thousandths(note) > 0;
  if (!ready)
    return { ready: false, note, counted, refused, missing: "0", extra: "0", good: "0", tooMuchRefused: false };
  const good = thousandths(counted) - thousandths(refused);
  return {
    ready: true,
    note,
    counted,
    refused,
    missing: text(Math.max(0, thousandths(note) - thousandths(counted))),
    extra: text(Math.max(0, good - thousandths(open))),
    good: text(Math.max(0, good)),
    tooMuchRefused: good < 0,
  };
}

/** "Bag" and "bag " are the same unit (as PurchasingText::key does). */
export const sameUnit = (a, b) => {
  const key = (value) => value.trim().replace(/\s+/g, " ").toLowerCase();
  return key(a) === key(b);
};
