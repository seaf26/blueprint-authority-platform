export const DESIGN_EN: Record<string, string> = {
  drawings: `
# Uploading drawings

## Who does this

The named lead of the discipline. Other consultant staff can open the drawings they are allowed to see.

![The consultant's design pages](/help/consultant-design-en.jpg)

## Before you start

- You have the discipline engineer role on the project.
- The project director has named you lead of the discipline.
- The file is ready: DWG, DXF or PDF.

## File names

Name the file with the sheet number, revision and title, for example ZH-A-101_P01_Ground-Floor-Plan.dxf. The upload form reads the name and fills the fields for you. Check the title: it may hold the whole file name.

## Upload a drawing

1. Open **Design** and press **Upload a drawing** at the top of the page.
2. In the Drawing file box choose the file, or drag it in.
3. Check the fields filled from the file name.
4. Add the scale if you want it.
5. Press **Upload drawing** and wait for the confirmation.

| Field | Example |
| Discipline | Architecture |
| Number | ZH-A-101 |
| Title | Ground floor plan |
| Type | Plan |
| Revision | P01 |

## Submit for review

1. Press **Open drawing**.
2. Press **Submit revision for review**.

Above the drawing, **Approval steps** then names who handles it: the technical sign-off, the chief executive's approval, and who it was sent to.

## Viewing a drawing

- DWG and DXF open in the browser viewer. You can zoom, pan and switch layers.
- The first time a CAD file is opened it is prepared, which takes a minute or two. The page checks by itself.
- PDF files open with a page preview.
- A drawing from a discipline lead is private to the consultant until it is sent to the owner.

## A new revision

1. Open the drawing.
2. Reserve a revision: type the new code, for example P02, and the revision it replaces.
3. Upload the file and attach it.

Old revisions stay in the history. Two revisions can be compared side by side.

## Change or remove a drawing

A drawing can be edited until it is approved. Deleting is asked from the consultant project director. A drawing that is in a transmittal, even a draft one, cannot be deleted.

## If something goes wrong

| What you see | What to do |
| The file is refused | Use DWG, DXF or PDF and check the file opens on your computer. |
| The viewer says it is preparing | Wait a minute and refresh. |
| No upload button | Check you are the lead of that discipline. |
| Wrong fields filled | Correct them before pressing Upload drawing. |
`,

  transmittals: `
# Transmittals

A transmittal is the formal way drawings pass from the consultant to the owner. It records what was sent, when, and when it was received.

## Who does this

| Step | Who |
| Prepare and issue | Consultant document controller |
| Receive and assign | Owner document controller |
| Review | The reviewers the owner assigns |

## Before the first transmittal

- The consultant gave someone the role Consultant Document Controller.
- The owner gave someone the role Document Controller.
- For architectural drawings, the consultant project director approved the concept: open **Design**, then the architectural concept submissions, and approve the exact version.

## Prepare and issue

1. Open **Design**, then the **Transmittals** tab.
2. Press **+ New transmittal**.
3. Tick the drawings and press **Create draft**.
4. Drag the cover letter onto the dashed box, or click the box to choose it.
5. Check it with Open in full viewer.
6. Press **Upload cover letter** and wait until it says the letter is attached.
7. Press **Issue transmittal** and confirm.

The page shows the transmittal number, for example BA-TR-0001.

> After issuing, the drawings in the transmittal cannot be deleted and the package cannot be changed. Send corrections as a new revision in a new transmittal.

## Receive and assign

1. On Home, under Transmittals to receive, press the transmittal.
2. Under Assign Owner Technical Reviewers tick the reviewers.
3. Press **Record receipt and assign**.

The system stamps the time of receipt and the review starts.

## Follow the progress

| Status | Meaning |
| Draft | Being prepared, not yet sent. |
| Awaiting receipt | Issued, the owner has not recorded receipt. |
| Under review | Received and with the reviewers. |
| All drawings decided | Every drawing is approved or rejected. |

The list can be filtered by status and discipline and downloaded as CSV. Days in review count from the owner's receipt.
`,

  "review-approval": `
# Review and approval

## Who does this

| Step | Who |
| Comment and sign off | The assigned owner technical reviewer |
| Answer comments | The consultant discipline engineer |
| Final approval | Owner chief executive |
| Freeze the design | Owner chief executive or consultant project director |

## Open the review

1. On Home, under Transmittals to review, press the transmittal.
2. With several drawings, the package opens with all of them and the cover letter. Choose one and open its review actions.
3. With one drawing, it opens directly.

## Comment on a drawing

1. Press **Comment on drawing** and click the exact spot.
2. Write the comment and choose how serious it is.
3. Save it.

The comment is pinned to that spot and shows on the drawing and in the review comments.

## Answer a comment

The comment page shows four steps and your next one.

1. Press **Upload corrected revision**, give the new code and attach the corrected file.
2. Return to the comment, write what you changed and press **Send reply**.
3. Press **Mark resolved**.
4. The reviewer checks it.

A reply is accepted only with the corrected revision, so the owner sees the fix and not only words.

## Close or send back

- If the fix is right, the reviewer presses **Close comment**.
- If not, the reviewer writes what is still wrong and sends it back to the consultant.

The corrected revision goes to the owner in its own new transmittal. The drawing page tells you this as the next step.

## Technical sign-off

The reviewer presses **Record technical sign-off**. It is refused while a major comment is open, and it works only for a revision the owner received in a transmittal. This is step 1 of 2.

## Chief executive approval

1. On Home, open the drawing awaiting approval.
2. Check the drawing and the sign-off.
3. Press **Approve** or **Reject** and confirm.

## Freeze the design

1. Open **Design**, then Design readiness.
2. Press **Freeze package** on a discipline.
3. Repeat for every discipline.

The tender cannot start until every discipline is frozen. Only the owner chief executive can reopen a frozen package. If a package will not freeze, the page lists each drawing and the reason, for example that it is waiting for the chief executive.

## Follow the work

- The Approval log shows every decision.
- Review times show how long reviews take.
- Team workload shows each manager the load on their own people only.
- The drawing register can be downloaded as CSV.
`,
};
