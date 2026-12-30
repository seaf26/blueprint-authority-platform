"use client";

import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { amount, materialName, type StockMaterial, type StockUseQuestion } from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { put } from "@/lib/i18n/stock-copy";

import { NoteLine, tall, useStockSend } from "../stock-parts";
import { Lines, ReasonStep, Row, when } from "./store-records";

/** Spec 381: a question about more used than planned, on the store page and beside the figures. */
export function UseQuestionRow({
  locale,
  materials,
  row,
}: {
  locale: DashboardLocale;
  materials: Pick<StockMaterial, "id" | "nameAr" | "nameEn" | "unit">[];
  row: StockUseQuestion;
}) {
  const { copy, busy, note, send } = useStockSend(locale);
  const material = materials.find((one) => one.id === row.materialId);
  const step = (name: string, body: Record<string, unknown> = {}) =>
    send(`/records/use-questions/${row.id}/${name}`, "POST", { ...body, recordVersion: row.recordVersion });
  const quantity = `${amount(row.notExplained, locale)} ${material?.unit ?? ""}`.trim();
  return (
    <Row
      id={row.id}
      value={quantity}
      badge={
        <StatusBadge status={row.state === "answered" ? "approved" : "pending"}>
          {copy.useQuestionStates[row.state]}
        </StatusBadge>
      }
      title={
        <>
          <p className="font-medium">
            <bdi>{material ? materialName(material, locale) : ""}</bdi>
          </p>
          <p className="text-sm">{put(copy.useQuestion, { number: amount(row.number, locale), code: row.itemCode })}</p>
        </>
      }
    >
      <p className="text-sm">{put(copy.useQuestionText, { quantity })}</p>
      {row.answer ? <p className="text-sm font-medium">{put(copy.answerIs, { answer: row.answer })}</p> : null}
      <Lines
        lines={[
          row.askedBy && put(copy.questionBy, { name: row.askedBy, when: when(row.askedAt, locale) }),
          row.answeredBy && put(copy.answeredBy, { name: row.answeredBy, when: when(row.answeredAt, locale) }),
        ]}
      />
      {row.can.answer ? (
        <ReasonStep
          label={copy.sendAnswer}
          question={copy.yourAnswer}
          busy={busy}
          onSend={(answer) => void step("answer", { answer })}
        />
      ) : null}
      {row.can.withdraw ? (
        <div>
          <Button variant="ghost" className={tall} disabled={busy} onClick={() => void step("withdraw")}>
            {copy.withdrawQuestion}
          </Button>
        </div>
      ) : null}
      <NoteLine note={note} />
    </Row>
  );
}
