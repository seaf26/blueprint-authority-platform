"use client";

import { useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TenderCommitteeClarificationRequest } from "@/server/auth/dashboard-data.mjs";

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("ba_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("ba_csrf=".length)) : null;
}

export function TenderCommitteeClarificationInbox({
  tenderId,
  requests,
}: {
  tenderId: string;
  requests: TenderCommitteeClarificationRequest[];
}) {
  const [message, setMessage] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const commands = useRef(new Map<string, string>());

  async function submit(requestId: string, event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const responseText = String(new FormData(form).get("response_text") ?? "");
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh this page to restore the secure session.");
      return;
    }
    if (!responseText.trim() || responseText.length > 10000) {
      setMessage("Enter a response of up to 10,000 characters.");
      return;
    }
    const commandId = commands.current.get(requestId) ?? crypto.randomUUID();
    commands.current.set(requestId, commandId);
    setPendingId(requestId);
    setMessage("");
    try {
      const response = await fetch(
        `/api/tenders/${encodeURIComponent(tenderId)}/committee-clarifications/${encodeURIComponent(requestId)}/responses`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
          body: JSON.stringify({ response_text: responseText }),
        },
      );
      const result = await response.json();
      if (response.ok && result.status === "submitted") {
        commands.current.delete(requestId);
        window.location.reload();
      } else if (response.status === 401) {
        setMessage("Your session expired. Sign in again to continue.");
      } else if (response.status === 409) {
        commands.current.delete(requestId);
        setMessage(
          "The response deadline has passed or this request changed. Refresh the page to see its current status.",
        );
      } else if (response.status === 403 || response.status === 404) {
        setMessage("This clarification is no longer available to your account.");
      } else {
        setMessage("The response result is not confirmed. Retry safely or refresh to check the saved history.");
      }
    } catch {
      setMessage("The response result is not confirmed. Retry safely or refresh to check the saved history.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Committee clarification requests</CardTitle>
        <CardDescription>
          Requests for your company and their recorded response history. Submitting here records a portal response;
          email delivery is not enabled.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {requests.length ? (
          requests.map((request) => {
            const deadlinePassed =
              request.responseDeadline !== null && new Date(request.responseDeadline).getTime() <= Date.now();
            return (
              <section key={request.requestId} className="space-y-3 rounded-md border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">Bid version {request.bidVersion}</Badge>
                  <span className="text-muted-foreground text-xs">
                    Requested {new Date(request.requestedAt).toLocaleString()}
                  </span>
                  {request.responseDeadline ? (
                    <span className="text-muted-foreground text-xs">
                      Response deadline {new Date(request.responseDeadline).toLocaleString()}
                    </span>
                  ) : null}
                </div>
                <p className="text-sm whitespace-pre-wrap">{request.content}</p>
                {request.responses.length ? (
                  <div className="space-y-2 border-l-2 pl-3">
                    {request.responses.map((response) => (
                      <div key={response.responseId} className="text-sm">
                        <p className="font-medium">Your response {response.responseNumber}</p>
                        <p className="whitespace-pre-wrap">{response.responseText}</p>
                        <p className="text-muted-foreground text-xs">
                          Submitted {new Date(response.submittedAt).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
                {deadlinePassed ? (
                  <p className="text-muted-foreground text-sm">The response deadline has passed.</p>
                ) : (
                  <form className="space-y-2" onSubmit={(event) => submit(request.requestId, event)}>
                    <label className="text-sm font-medium" htmlFor={`committee-response-${request.requestId}`}>
                      Add a response
                    </label>
                    <textarea
                      id={`committee-response-${request.requestId}`}
                      name="response_text"
                      required
                      maxLength={10000}
                      rows={4}
                      className="border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
                      placeholder="Write your response"
                    />
                    <Button type="submit" size="sm" disabled={pendingId !== null}>
                      {pendingId === request.requestId ? "Submitting…" : "Submit response"}
                    </Button>
                  </form>
                )}
              </section>
            );
          })
        ) : (
          <p className="text-muted-foreground text-sm">
            No committee clarification requests are available to your company.
          </p>
        )}
        {message ? (
          <p role="status" className="text-muted-foreground text-sm">
            {message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
