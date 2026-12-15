# Spec 357: Site agent

Owner decision 15 Dec 2026: the AI should act "more like an agent".

- **Do it for me, I confirm.** The person writes or says one request (one optional photo). The agent splits it into
  steps, one per site form, and fills each form. Every step waits for the person: **Confirm** opens the form, filled in,
  with its review card; the form's own **Send** sends it. **Skip** drops the step. Nothing is sent from the panel.
- **Nothing runs on its own.** Every step is confirmed by the person.
- **A button on every page.** "Agent" in the top bar opens a side panel. Not drawn while the AI is off, or when the
  person may fill no site form.
- **First job: site forms only.** Inspection request, RFI, daily report (contractor site engineer) and NCR (resident
  engineer), each on the contracts where that form's own assistant is open to the person.

## Rules

- The planner is offered only the forms this person may fill on the chosen contract; any other step is dropped.
  At most four steps, each form once.
- Each step is drafted by that form's existing assistant (specs 301, 350, 351), with its own access check and prompt.
- Counts against the company's monthly AI answers: one for the plan, one per drafted step.
- Never approves, signs, grades, certifies, awards or pays. Nothing is stored except the usage row.

## API

- `GET /api/v1/agent`: available, remainingThisMonth, contracts with their forms.
- `POST /api/v1/contracts/{contractId}/agent/plans` (multipart: request, locale, photo): reply plus steps
  `{form, request, status, reply, draft, observations}`.

## Web

- `_components/header/site-agent-button.tsx`: button and panel.
- `lib/agent-fill.ts`: hands a step's draft to its form; the four site forms call `useAgentFill`.
