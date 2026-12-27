export const REFERENCE_EN: Record<string, string> = {
  roles: `
# Roles

A role is given to a person for the whole company, a project, a tender or a contract. A person can hold several roles.

## Owner

| Role | Main work |
| Company administrator | Members, roles, profile and subscription. |
| Chief Executive (CEO) | Approves drawings, freezes design, awards, signs, approves payments. |
| Project Manager | Creates projects, appoints consultants, signs the handover. |
| Procurement Manager | BOQ sheets, tenders and contract drafts. |
| Technical Reviewer | Reviews and signs off drawings. |
| Document Controller | Receives transmittals and assigns reviewers. |
| Tender Technical Evaluator | Reviews prequalification and scores technical bids. |
| Tender Committee Chair | Leads the opening and sends the recommendation. |
| Tender Committee Member | Attends the opening and answers the recommendation. |
| Finance | Payment certificates and transfers. |

## Consultant

| Role | Main work |
| Project Director | Names discipline leads, approves concepts, freezes design. |
| Design Project Director | Answers bidder questions and scores the technical part. |
| Discipline Engineer | Uploads and corrects drawings. |
| Document Controller | Prepares and issues transmittals. |
| Resident Engineer | Leads supervision, routes inspections, raises NCRs, certifies claims. |
| Supervision Site Engineer | Inspects work in the ticked disciplines. |
| Quantity Surveyor | Measures claims. |

## Contractor

| Role | Main work |
| Director | Registers for tenders, signs, accepts awards, confirms receipt. |
| Contracts Manager | Follows a tender the company registered for. |
| Estimator | Prices and sends bids, keeps rates. |
| Site Manager | Programme, daily report, site team, NCR replies. |
| Site Engineer | Shop drawings, inspection requests and claims. |
| Storekeeper | Counts, receives and gives out material. |

## Choosing the right role

- Give the role where the work is: a tender role on the tender, a site role on the contract.
- Read the whole name before giving it. A project director and a discipline engineer are different.
- The platform administrator adds customer companies and does not see their private work.
`,

  "records-privacy": `
# Records and privacy

## Who sees what

| Information | Who sees it |
| Project budget | The owner company. |
| Payments | The people whose role includes them. |
| Another bidder's registration, questions or prices | Nobody outside the owner's tender team. |
| Sealed bids | Nobody before the opening session. |
| Work items and rates | Only the company that owns them. |
| Stores | Only the contractor. |
| Structural inspection | Engineers whose role names that discipline, and managers. |

Links you cannot use are not shown.

## Company separation

The same project page shows different things to different companies. For example, the owner sees the budget and payments while the design consultant sees neither.

## Activity log

Records, then Activity log, shows who did what. The owner sees the actions on the project, except other companies' tender actions. Other companies see their own.

## Documents

Records, then Documents, holds the bill of quantities, conditions, specifications and penalty rules. Only the owner's procurement manager can open it. Excel files open for viewing inside the app. Documents have versions; an older version stays available.

## Export and print

Anyone who can see a list can export it, and the export is logged. Forms and reports print or save as PDF with the layout of the reader's company.

## Your sign-in

Your browser holds only a session cookie that scripts cannot read. Sign out on shared devices.
`,

  "ai-helpers": `
# AI helpers

AI helpers appear only when they are switched on for the system.

## What is available

| Helper | What it does | Who uses it |
| Snap and speak | Fills an inspection request from a photo and your voice. | Site staff |
| Agent | Turns a request in your words into steps you confirm. | Anyone, within their role |
| Ask your project | Answers questions about site and progress. | Managers |
| Prequalification summary | Summarises a bidder's answers. | Evaluator |
| Rate item match | Suggests library items for a price line, never prices. | Contractor |
| Price review | Reviews opened bid prices line by line. | Chair, procurement, chief executive |

## Using the Agent

1. Press **Agent** at the top of any page.
2. Write what you want, for example "Fill an inspection request for interior paint, ground floor, tomorrow".
3. Read each step and confirm it.
4. Check the filled form and send it yourself.

## Limits

- AI never approves, awards, signs or pays.
- Ask your project refuses questions about money.
- It can do only what your role allows.
- It can be wrong. Check names, quantities and dates.

## What is sent

The text, photos and records needed for the job are sent to the AI provider to produce the answer.
`,

  troubleshooting: `
# Common problems

## Access

| Problem | Reason | Solution |
| A project or tender is missing | No role on it. | Ask your administrator to give the role on it. |
| A button is missing | Your role does not allow that action. | Check the role name and Where. |
| A page says unavailable | The role ended or does not cover this item. | Ask your administrator. |

## Design

| Problem | Reason | Solution |
| Drawing will not open | It is still being prepared. | Wait and refresh. |
| Cannot send a transmittal | No document controller role, or the concept is not approved. | Give the role or approve the concept. |
| Reply to a comment refused | No corrected revision attached. | Upload the corrected revision first. |
| Sign-off refused | A major comment is open, or the revision was not received. | Close the comment or record receipt. |
| Package will not freeze | A drawing is not approved or a comment is open. | Follow the list under the button. |

## Tender and contract

| Problem | Reason | Solution |
| Estimator cannot price | No Estimator role on the tender. | The administrator gives it. |
| Opening does not start | Time not reached or a required member is absent. | Wait, or record attendance. |
| Contract cannot be signed | Inspection times are not set, or another item in the yellow box. | Complete the listed items. |

## Site and payments

| Problem | Reason | Solution |
| Work item not in the inspection list | No approved shop drawing covers it. | Submit and approve the shop drawing. |
| Engineer gets no inspections | The discipline is not ticked on the role. | Tick it in Role access. |
| Claim quantity refused | No passed inspection behind it. | Request the inspection first. |

## Still stuck

Note the page address and the message, take a screenshot and send them to your company administrator.
`,
};
