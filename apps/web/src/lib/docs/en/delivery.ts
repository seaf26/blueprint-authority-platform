export const DELIVERY_EN: Record<string, string> = {
  contract: `
# Contract and signing

## Who does this

| Step | Who |
| Draft the contract | Owner procurement manager |
| Sign for the owner | Owner chief executive |
| Sign for the contractor | Contractor director |
| Appoint supervision | Owner project manager |

## Create the draft

1. Open **Contract** and create the draft from the accepted award letter.
2. Check the bill of quantities. It is filled from the winning bid: lines, quantities and rates, with provisional sums as lump sums.
3. Set the retention percentage and the payment period.

## Inspection response times

1. Open the draft's BOQ.
2. Set the response hours for standard work and for complex work.
3. Mark each line standard or complex.
4. Press **Save**. This locks the bill of quantities.

A yellow box lists anything that still stops signing.

## Sign

1. The owner opens Contracts to sign and signs.
2. The contractor opens Contracts to sign and signs. Either side can go first.

The contract is then **Active** for both.

## Appoint the supervising consultant

1. Open the project, then Contract, then Appointments.
2. Choose the consultant company and press **Appoint**.

## Give the site teams their roles

Give these on the contract, after the appointment.

| Company | Roles |
| Consultant | Resident engineer, supervision site engineers with their disciplines, quantity surveyor |
| Contractor | Site manager, contractor site engineer, director |
| Owner | Project manager, procurement manager, chief executive, finance |

> A supervision engineer receives inspection requests only in the disciplines ticked on their role. No discipline ticked means no requests.
`,

  "handover-programme": `
# Site handover and programme

## Three-party site handover

The site opens only when the owner, the contractor and the consultant sign the same handover.

1. The resident engineer opens **Contract**, then Site handover.
2. Fills in the form, attaches the handover file and saves.
3. The owner project manager, the contractor site manager and the resident engineer each sign, in any order.

The contract Overview then shows the gate as passed and the Site changes from **Locked** to open.

A new version of the handover file must be signed again by all three.

## The baseline programme

1. The contractor site manager opens **Contract**, then Programme.
2. Uploads the file from Primavera P6 (.xer or XML) or a CSV file.
3. Checks the activities the system read, and saves.
4. Presses **Submit**.

## Approve the programme

1. The resident engineer opens the same page.
2. Approves or returns it. The planned completion date must match the contract unless the resident engineer overrides it.

The approved version becomes the baseline and the Overview shows it.

> The programme card is a warning only. The site is already open after the handover.

## Progress

The contractor enters the percent complete and the actual dates of the activities and submits. They are compared with the baseline.
`,

  "site-inspections": `
# Inspection requests

An inspection request asks the consultant to check work before it is covered or paid.

## Who does this

| Step | Who |
| Shop drawing and request | Contractor site engineer |
| Route | Resident engineer |
| Inspect and grade | Supervision site engineer of the discipline |

## Before you start

- The site is open.
- The discipline's design drawing is approved.
- An approved shop drawing covers the work item.

## Submit a shop drawing

1. Open **Site**, create a site record and choose **Shop drawing**.
2. Choose the approved design drawing it is based on.
3. Choose the discipline.
4. Attach the file as a PDF and submit.

The consultant opens Review and respond and approves it, or returns it.

> Only work items covered by an approved shop drawing appear in the inspection request.

## Request an inspection

1. Open **Site**, create a site record and choose **Inspection request**.
2. Pick the work item.
3. Type the location, for example "Ground floor, grid A to B, 1 to 2".
4. Choose the time.
5. Add a photo, which is required. You can add a voice note.
6. Submit.

## With the AI helper

Take one photo and say what you need. The form is filled for you. Check every field and press **Send**. Nothing is sent without you.

## On a phone and without signal

Add the website to the phone's home screen. It keeps your own work and site lists, so you can record without signal. Records send when the connection returns. The arrival time is the official time.

## Route and inspect

1. The resident engineer opens the request and gives it to an engineer, or the engineer presses **Claim**.
2. The engineer inspects, chooses the grade, adds notes and photos, and submits.

## Grades

| Grade | Meaning | What happens next |
| A | Accepted. | The approved quantity is recorded and can be claimed. |
| B | Accepted with an open condition. | The quantity can be claimed; the condition stays visible. |
| C | Correction required. | The contractor corrects and it is inspected again. |
| D | Non-conformance. | A non-conformance report is raised and must be answered and closed. |

The contractor site manager can dispute a grade from the record.

## Print the record

Open **Site**, then Records to print. It gives the blank and filled forms with the company logos, to print or save as PDF.
`,

  "site-quality": `
# Quality and questions

## Non-conformance report (NCR)

A report that work does not meet the specification. A grade D inspection raises one, and the resident engineer can also raise one by hand. A later reinspection with grade A makes it ready for the consultant to close.

1. Open **Site** and raise a manual NCR.
2. Choose the discipline and how serious it is.
3. Type the location and describe the problem.
4. Set the deadline and attach a photo or document.
5. Raise it.

## Answer an NCR

1. The contractor site manager opens the NCR and writes the corrective action.
2. The consultant checks the work and closes it, or returns it.

Open and late reports show on the Overview and Home.

## Request for information (RFI)

1. Raise the question. You can start it from a pin on a drawing with **Raise RFI from this pin**.
2. The consultant document controller routes it to the design discipline.
3. The design discipline engineer answers it from their list of requests.

## Testing and planning records

| Record | Used for |
| Concrete pour and cube results | Tying test results to what was poured. |
| Inspection and test plan | What must be checked and when. |
| Risk | What could go wrong and who watches it. |
| Change request | Asking for a change before it becomes a variation. |

## Quality reports

The project has a site quality report and a monthly quality report that can be printed.
`,

  "site-daily-work": `
# Daily work on site

## Daily site report

1. The contractor site engineer opens Site report.
2. Fills in labour, plant, weather and work done. You can speak instead of typing.
3. Submits.

The report prints with both company logos.

## Site forms

The paper site forms are filled in under **Site**, then Site forms: material submittals, pour permits, checklists, test reports and more. A submitted form gets its number on the contract, is answered by the other side and prints on A4 with both companies' logos.

![Choosing a site form](/help/contractor-site-en.jpg)

## Staff tasks

1. The resident engineer or the contractor site manager opens Staff tasks.
2. Writes the task, chooses the person and the due date.
3. Saves.

It appears first on that person's Home.

## Change log

Lists the change requests and variation orders of the contract.

## Contract chat

- Only people on the contract can read it.
- Messages arrive at once and are never deleted.
- You can link a record in a message. The link opens only for people allowed to see it.
- A message never approves anything.
`,

  "stores-equipment": `
# Stores and equipment

These pages belong to the contractor. The owner and the consultant do not see the stores.

## Count the store

1. Open the store and press **First count of a material**.
2. Choose a material and type what you counted.
3. Repeat for each material.

## Receive a delivery

1. Type the quantity on the delivery note, what you counted, and what you refused and why.
2. Photograph the delivery note and save.

Only the accepted quantity enters the store.

## Give out material

1. Open the request from the site and press **Hand over**, or press Give out material if nobody asked in the app.
2. If it is more than planned, write why. The site manager sees it.

A wrong entry is undone with a reason; both entries stay in the history.

## Equipment list

Open **Company**, then **Equipment**. Add a machine with its name, code, whether it is owned or rented, and where it is.

![The equipment list](/help/contractor-equipment-en.jpg)

## Equipment papers

1. On the machine press **Add paper**, or Renew on a paper that is ending.
2. Choose a photo or PDF, type the date it is valid until and save.

The bell warns 30 days before a paper ends, 7 days before and on the last day. If a required paper ends, the machine cannot be sent to a project until it is renewed. You can share a paper with the resident engineer for a machine on their site.
`,

  payments: `
# Payments

A claim can include only quantities that passed inspection. It then moves through named steps until the contractor confirms the money arrived.

## Who does this

| Step | Who | What they do |
| 1 | Contractor site engineer | Claims the passed quantity and submits. |
| 2 | Quantity surveyor | Checks each quantity, changes one with a note, and approves. |
| 3 | Resident engineer | Certifies. |
| 4 | Owner chief executive or finance | Checks the amount due and approves. |
| 5 | Owner finance, then contractor | Records the transfer; the contractor confirms receipt. |

![The owner's payments](/help/owner-finance-en.jpg)

## Make a claim

1. Open **Payments**.
2. Enter the quantities of work that passed inspection.
3. Submit.

A quantity with no passed inspection behind it is refused.

## Measure and certify

1. The quantity surveyor opens Claims to measure, checks each line, adds a note where a quantity changes and approves.
2. The resident engineer opens Claims to approve and certifies.

## Approve and pay

1. The owner opens the waiting claim from Home.
2. Checks the certified amount, the retention and the amount due, and approves.
3. Owner finance, not the person who approved, records the transfer reference and date, attaches the bank advice and saves.

## Confirm receipt

The contractor director opens the certificate and presses **Confirm receipt**. Both sides then see it as **Paid**.

The system records payments. It does not move money: the transfer is made through your bank.

## Disputes

A claim line can be disputed with a reason. The history keeps every step.
`,

  "changes-completion": `
# Changes and completion

## Change requests and variations

1. A change request records what is asked and why.
2. A variation order changes the contract. Each new edition is a new version.
3. The signed contract is not rewritten; the variation sits beside it.

## Penalty candidates

The system lists delays or events that may carry a penalty under the contract. It is a list to review. It charges nothing by itself.

## Practical completion

Open **Contract**, then Completion. It may not be possible while inspections or non-conformance reports are still open. Close them first.

## Defects period

Defects found after completion are recorded on the same page and followed until closed.
`,
};
