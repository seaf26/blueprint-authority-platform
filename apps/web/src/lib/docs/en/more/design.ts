const drawings = `
## The Design pages and who sees them

Open a project, then **Design**. The tabs along the top are **Drawings**, **Review**, **Comments**, **Transmittals**, **Approval log**, **Review times**, **CEO decisions** and **Team workload**. You only see a tab if your role can open that page, so your row of tabs may be shorter than a colleague's.

| Role | Main work on drawings |
| Consultant Project Director | Names the discipline leads, sets the project rules, decides architectural concepts, approves delete requests, can freeze a discipline |
| Consultant Discipline Engineer (named as lead) | Uploads drawings and revisions, submits them, answers review comments |
| Consultant Document Controller | Sends drawings to the owner in transmittals |
| Owner Document Controller | Records receipt and chooses the reviewers |
| Owner Technical Reviewer | Comments, closes comments and signs off |
| Owner chief executive | Approves or rejects, freezes and reopens disciplines |

There are five disciplines: Architecture, Structural, MEP, Low current and Civil. What you can see and do is limited to the disciplines your role covers.

## What is on the Drawings page

The page is called **Drawings and freeze readiness**. At the top are two buttons, **Upload a drawing** and **Transmittal review**. Below them you find these parts. Some appear only for certain roles.

- **Tender gate**: shows **Open** when a tender package can be prepared, or **Locked** with the number of disciplines that are not ready. **Jump to blocker** takes you to the first problem.
- One card for each discipline: how many drawings it has, how many are in the frozen set, its open blockers and whether a lead is named.
- The design team panel, where leads are named.
- The architectural concept submissions.
- **Delete requests** waiting for a decision.
- The **Upload a drawing** card.
- The **Drawing register**.
- The card **Compose a transmittal**, described in [Transmittals](transmittals).
- **Design readiness**, where disciplines are frozen. See [Review and approval](review-approval).
- **Design progress**, **Design notices**, **Coordination dependencies** and **Design settings**.

## Naming the discipline leads

Each discipline needs one lead before its drawings can be registered. Only the Consultant Project Director can name or change a lead. Everyone else sees the names without the buttons.

1. In the design team panel, find the discipline.
2. Open the list **Choose a lead** and pick a colleague.
3. Press **Assign lead**. If the discipline already has a lead, the button reads **Change lead**.

The list only offers colleagues who have the role Consultant Discipline Engineer on this project. If it says **Nobody to choose yet**, ask your company administrator to give a colleague that role. See [Roles](roles) and [Projects and team](projects-team).

| Message | What to do |
| This colleague can't lead this discipline | Give the colleague the Consultant Discipline Engineer role on this project |
| This discipline changed while you were working | Reload the page and choose again |

A review comment goes to the person who is lead when it is written. Name the right lead before the review starts.

## The upload form, field by field

Press **Upload a drawing**, then **Start** if the card is closed. The form has two parts: **1. Drawing file** and **2. Drawing details**.

The file box accepts DWG, DXF and PDF. DWG or DXF is preferred because reviewers can open it in the drawing viewer. A PDF shows only as a picture. Keep each file under 50 MB. Use **Choose another file** to replace your choice.

| Field | Required | What to enter |
| Discipline | Yes | One of the disciplines you lead |
| Drawing number | Yes | Up to 128 characters. Each number is used once in a project |
| Drawing title | Yes | Up to 255 characters |
| Drawing type | Yes | Plan, Section, Elevation, Detail, Schedule, Layout or Diagram |
| Revision | Yes | Up to 64 characters. Starts as P01 |
| Scale (optional) | No | Up to 64 characters, for example 1:100 |
| Sheet size | No | Under More sheet details. Up to 32 characters, for example A1 |
| Projection | No | Under More sheet details. First angle, Third angle or Not given |

### What is filled in from the file name

The form reads the file name and fills only the fields that are still empty. Always check them.

- The number is the first part of the name, before the first underscore or space.
- A part such as P01, C02 or a plain number is read as the revision.
- The title is the whole file name without its ending. Shorten it by hand if you want a clean title.
- The discipline is guessed from the letter in the sheet number: A for architecture, S for structural, M, E or P for MEP, L for low current, C for civil.
- The type is set to Plan if the name contains the word plan.

### What happens when you press Upload drawing

The system does three things in order and shows each one: it adds the number to the register, reserves the revision, then uploads the file. Do not close the page until you see the number, the revision and the word uploaded. Then choose **Open drawing** or **Upload another drawing**.

If it stops half way, you see that the drawing is in the register but the upload did not finish. Press **Try again**, or **Open the drawing to finish** and attach the file there. Do not register the same number a second time.

### Upload messages

| Message | What to do |
| Choose the drawing file first. | Add a file in the file box |
| This drawing number is already registered in the project. | Use a different number, or open the existing drawing and add a revision |
| This revision code is already used for the drawing. | Change the revision code and try again |
| Your current role or discipline assignment does not allow drawing registration. | Ask the Consultant Project Director to name you lead of that discipline |
| This discipline is frozen and cannot accept new drawings. | The Owner chief executive must reopen the discipline first |
| The drawing could not be registered. Check the required fields and their maximum lengths. | Fill the required fields and shorten long text |
| The file was refused. | Check it is a DWG, DXF or PDF that opens on your computer |
| The file could not be uploaded. | Check your internet connection and try again |

A warning that the number does not begin with the project prefix does not stop you. You can still register it.

## The drawing register

Each row shows **Drawing no. and title**, **Rev**, **Discipline**, **Type · scale**, **Latest revision**, **Comments**, **Freeze** and an **Open** button. The buttons above the table filter by discipline. **Blocks freeze** marks a drawing that is holding up its discipline.

| Latest revision | Meaning |
| None yet | The drawing has no revision |
| Awaiting file | A revision is reserved and has no file |
| Draft | The file is in, not yet submitted |
| Submitted for review | Sent for review by the designer |
| Pending CEO decision | Signed off technically, waiting for the chief executive |
| Approved | Approved by the chief executive |
| Rejected | Sent back. A new revision is needed |
| Frozen | Part of a frozen or issued set |

**Download CSV** saves the register as a spreadsheet file. Anyone who can see the list may download it, and each download is written to the activity log.

## Inside one drawing

The top of the page shows the title, number and discipline, with the buttons **Edit drawing**, **Delete drawing** and **Drawing register** when you may use them.

- **Approval steps**: **1. Technical sign-off** and **2. CEO approval**, each showing Done, Waiting, Not yet or Rejected, and the names of the people.
- The drawing itself, with its revision and status.
- Your next step on the current revision.
- **Sheet details**: scale, sheet size, projection and CAD file name. Only the designer of the discipline can add or change them.
- **Revisions**: every revision, marked **Current** or **Viewing**, with upload and review dates.
- **Review comments** on this drawing, and site notes.

### The drawing viewer

DWG and DXF files open in the viewer as you scroll to them. You can also press **Open in drawing viewer**. The first time, the file has to be prepared, which can take a few minutes. The page checks by itself. If it says the drawing is still being prepared, come back a few minutes later.

PDF and picture files open as a page preview. The preview buttons are **Zoom in**, **Zoom out**, **Fit to screen**, **Full screen**, **Previous page** and **Next page**. Drag to move. Pinch, hold Ctrl and scroll, or double-click to zoom. **Download evidence** saves the file.

| Message | What to do |
| The drawing could not be prepared for the viewer. | Press Try again, or download the file and open it on your computer |
| The drawing viewer is not switched on for this platform yet. | Download the file |
| The drawing viewer supports DWG and DXF files only. | Use the preview or download |
| The viewer could not be loaded. | Check your connection and try again |

## Revisions

A new revision is made in two steps. Only the designer of that discipline can do it.

1. Under **Reserve a revision**, type the **Revision code**, up to 64 characters, for example P02.
2. If it replaces an older one, choose it under **Revision being superseded (optional)**.
3. Press **Reserve revision**.
4. Under your next step, choose the file in **Drawing file (DWG, DXF or PDF)** and press **Upload and attach**.

If the file uploads but is not attached, press **Retry attachment**. A code can be used only once on a drawing, and a revision can be replaced only once. Old revisions are never removed.

To compare two revisions that have files, press **Compare revisions**, choose the **First revision** and the **Second revision**, and preview them side by side.

## Edit or delete a drawing

The designer of the discipline and the Consultant Project Director can edit the number, title, type, scale and sheet size. Press **Edit drawing**, then **Save changes**. The discipline cannot be changed. Every change is recorded. Editing stops once any revision is approved, or while the discipline is frozen.

To delete, press **Delete drawing** and write the reason, up to 500 characters. The designer presses **Ask to delete**. The Consultant Project Director then presses **Approve delete** or **Keep drawing** in **Delete requests**. When the director deletes, the button is **Delete now** and it happens at once.

> A drawing cannot be deleted once it has an approved revision or has been put in a transmittal, even a draft one. A deleted drawing is hidden but stays in the history, and its number becomes free again. There is no button to bring it back.

## Project settings for drawings

Open **Design settings** on the Drawings page. Only the Consultant Project Director can change them.

- **Drawing number prefix**: type a **Preferred prefix** of up to 64 characters and press **Save prefix**. A different number only gives a warning.
- **Architectural concept gate**: choose **Require approved concept**, **No concept requirement** or **Leave unconfigured**, then **Save project rule**. While it is unconfigured, architectural revisions cannot be submitted or issued.

## Architectural concept submissions

When the gate requires it, the architectural concept must be approved first.

1. In **Architectural concept submissions**, choose the **Concept file** and press **Submit concept**. A discipline engineer or the Consultant Project Director can submit.
2. The status becomes **Waiting for a decision**.
3. The Consultant Project Director opens the file and presses **Approve exact version** or **Return for revision**, then confirms.
4. The status becomes **Approved** or **Returned for revision**. After a return, submit a new file.

A decision is recorded with the director's name and cannot be undone. Earlier submissions stay listed. A newer submission needs its own approval.

## Coordination dependencies

The Consultant Project Director can note that one discipline is waiting on another. Choose the two disciplines and the responsible person, describe the problem and press **Record dependency**. When it is solved, write the reason and press **Record closure**. These notes do not change approvals, freezing or the tender gate.

## Worked example

The structural lead has a file called ST-S-201_P01_Foundation-Plan.dwg. She presses **Upload a drawing** and adds the file. The number ST-S-201, revision P01, discipline Structural and type Plan are filled in. She changes the title to Foundation plan, types 1:100 and presses **Upload drawing**. She opens the drawing, checks it in the viewer and presses **Submit revision for review**. The document controller can now include it in a transmittal.

## Common questions

### Why can't I see Upload a drawing or use it?

You need the Consultant Discipline Engineer role and to be named lead of a discipline.

### I uploaded the wrong file. What now?

If it has not been approved, reserve a new revision and upload the correct file. If the whole drawing is a mistake and was never put in a transmittal, ask to delete it.

### Can I draw on a drawing here?

The design drawing page lets reviewers pin written comments to a spot. It has no pen or shape tools. Drawing markup belongs to the site pages. See [Site daily work](site-daily-work).
`;

const transmittals = `
## Where to work with transmittals

| Place | What you do there |
| Design, Drawings, Compose a transmittal | Prepare and issue a package |
| Design, Review | Record receipt, choose reviewers, open the files |
| Design, Transmittals | Follow every package and its dates. Read only |
| Home | Shows packages waiting for you to receive or review |

The **New transmittal** button on the Transmittals tab takes you to the compose card. It appears only if you can prepare packages.

## Who may do what

- Only the Consultant Document Controller can create a draft, attach the cover letter and issue. The role must cover every discipline in the package.
- Only the Owner Document Controller can record receipt and choose reviewers.
- Only Owner Technical Reviewers can be chosen, and you cannot choose yourself.
- Reviewer names are shown to the owner's team only.

## Before you prepare a package

- Every drawing you want to send needs an uploaded file.
- Ask the designer to press **Submit revision for review** first. The technical sign-off is refused for a revision that was not submitted.
- If the package has architectural drawings, the concept gate must be set. If the project requires an approved concept, the latest one must be approved. See [Uploading drawings](drawings).
- Have the signed cover letter ready as a PDF.

## Prepare and issue, step by step

The card shows three parts: **Drawings in this package**, **Cover letter** and **Issue to the owner**.

1. Under **Select revisions to include**, tick the revisions. Only revisions with an uploaded file are listed. You can preview each one.
2. Check the drawing number and revision code of each tick.
3. Press **Create draft**. The list of drawings is now fixed.
4. In **Cover letter**, choose the PDF. Press **Open in full viewer** if you want to check it.
5. Press **Upload cover letter** and wait for **Cover letter attached**.
6. Press **Issue transmittal**.
7. In **Confirm transmittal action**, press **Continue**.

The package gets its number, such as BA-TR-0001. Numbers run in order within the project. The status shown is **Sent** and the package goes to the owner's company.

> There is no button to add or remove drawings in a draft, and no button to delete a draft. A drawing that is in any package, even a draft, can no longer be deleted. Check your selection before you press Create draft, and finish the package in one sitting.

> Issuing cannot be undone. An issued package cannot be edited or withdrawn. Send corrections as a new revision in a new package.

## Messages while preparing

| Message | What it means and what to do |
| Select at least one revision. | Tick a drawing |
| No revisions with uploaded evidence | Ask the designer to upload the drawing files first |
| Why this package can't be issued yet: the concept gate is not chosen | The Consultant Project Director sets the Architectural concept gate on the Design page, then issue again |
| Why this package can't be issued yet: the concept is not approved | The Consultant Project Director approves the latest concept, then issue again |
| This draft changed in another window. | Refresh the page, then issue again |
| The package is incomplete or its current evidence changed. | Keep the draft, refresh the page and try again |
| This project or action is not available to your current account. | Check you hold the document controller role for all these disciplines |

If the cover letter upload is interrupted, press **Retry same upload**. The letter does not get uploaded twice. No email is sent from this screen.

## Record receipt and choose reviewers

The Owner Document Controller does this once for each package.

1. On Home, under **Transmittals to receive**, press the package. You can also open **Design**, then **Review**.
2. Find it under **Sent packages awaiting receipt**.
3. Open the files and the cover letter if you want to check them.
4. Under **Assign Owner Technical Reviewers**, tick at least one person.
5. Press **Record receipt and assign**.

The button stays grey until someone is ticked. There is no second confirmation. A green message shows the package number and who it was sent to. The system records the time of receipt, the review starts and each reviewer gets a notice.

> Check the names before you press the button. A package can be received only once, and there is no button to change the reviewers afterwards.

| Message | What to do |
| Choose at least one eligible reviewer. | Tick a name |
| No other active Owner Technical Reviewer has current Design access | Ask your company administrator to give a colleague the Technical Reviewer role |
| The package changed or was already received. | Refresh the page and look at its current state |
| The receipt inbox is not available to this account. | You need the Owner Document Controller role |

## The reviewer's queue

Reviewers find their packages under **My assigned review queue** on the Review page, or on Home under **Transmittals to review**. From Home, a package with one drawing opens straight on that drawing. A package with several opens on the package in the list. For each drawing press **Open exact revision history and review actions**. You can also use **Preview file**, **Download exact file** and open the **Cover letter**. PDF, PNG, JPEG and WebP can be previewed. Download other formats.

| Label | Meaning |
| Review SLA not configured | The project has no review period, so there is no due date |
| Within review SLA | Still inside the review period |
| Review overdue | The review period has passed |

The review files are the exact versions that were issued. A later revision does not replace them.

## The Transmittals tab

Four counters sit at the top: **Awaiting receipt**, **Under review**, **Past review due date** and **All drawings decided**. Filter by **Status** and **Discipline**.

| Column | Meaning |
| Transmittal | The package number, or Draft with no number yet |
| Disciplines | Which disciplines are inside |
| Sent | When it was issued |
| Received | When the owner recorded receipt |
| In review | Days counted from receipt |
| Status | Draft, Awaiting receipt, Under review or All drawings decided |

Press a package to see its record: **Review tracking** with the dates for draft, issue, receipt, due date and decisions, the **Bundled drawings** with their current status, and the **Package details** with sender, receiver and cover letter. Drawings in disciplines you cannot see are only counted, not named. A package counts as decided when every drawing in it is approved or rejected. There is no separate reply letter.

**Download CSV** saves the list, and the download is written to the activity log. The list shows the newest 500 packages.

## Worked example

The document controller ticks three structural drawings at revision P01, presses **Create draft**, uploads the signed letter and presses **Issue transmittal**. The package is BA-TR-0004. The owner's document controller sees it on Home, ticks one reviewer and presses **Record receipt and assign**. The reviewer now finds BA-TR-0004 under Transmittals to review. Two drawings are signed off and approved. The third gets a major comment, so the designer corrects it as P02, submits it, and it travels in a new package.

## Common questions

### Why can't the reviewer sign off a submitted drawing?

The revision must be inside a package that the owner has recorded as received, and the reviewer must be assigned to that package. The drawing page shows **Go to transmittals** when the package has not been sent.

### Can one package mix disciplines?

Yes, if your document controller role covers all of them.

### Does sending again replace the old package?

No. Every package stays in the record with its own number and dates.
`;

const reviewApproval = `
## The whole route for one revision

| Step | Who | Status afterwards |
| Upload the file | Lead of the discipline | Draft ready for submission |
| Submit revision for review | Lead of the discipline | Submitted for review |
| Issue a transmittal | Consultant Document Controller | The package is Sent |
| Record receipt and assign | Owner Document Controller | The package is Under review |
| Comment and correct | Reviewer and designer | Comments open, resolved, closed |
| Record technical sign-off | Assigned reviewer | Pending CEO decision |
| Approve or Reject | Owner chief executive | CEO approved or CEO rejected |
| Freeze package | Chief executive or Consultant Project Director | The discipline is Frozen |

## Submit a revision

Open the drawing and press **Submit revision for review**. The button appears only for the lead of the discipline, on a draft revision that has a file. A revision can be submitted once.

| Message | What to do |
| Available only to the currently assigned Consultant Engineer for this discipline. | Ask the lead to submit, or ask to be named lead |
| This revision changed or was already submitted. | Refresh to see its state |
| The revision cannot be submitted. Check its evidence and project review requirements. | Check that the file is attached and the discipline is not frozen |
| The Architectural concept gate has not been configured for this project. | The Consultant Project Director sets the gate |
| The latest exact Architectural concept revision needs approval before submission. | The Consultant Project Director approves the concept |

## Writing a review comment

Only an Owner Technical Reviewer who is assigned to a received package containing the revision can write a comment. The discipline must also have a named lead, because the comment is given to that person.

1. Open the drawing.
2. Press **Raise a comment on this revision**.
3. Under **Classification** choose **Major** or **Minor**.
4. Write the **Comment**, up to 10,000 characters.
5. Press **Raise comment**.

To pin the comment to a spot on a DWG or DXF drawing, open the viewer, press **Comment on drawing** and click the spot. Use **Move the spot** to change it before sending. Pinned comments are labelled C1, C2 and so on. Press **Show on drawing** to find one again.

> A comment is saved and visible as soon as you send it. There is no private draft and no button to edit or delete it. Read it before you press Raise comment.

A **Major** comment blocks the technical sign-off and the freeze until it is closed. A **Minor** comment does not. A frozen discipline accepts no new major comment.

## Comment statuses

| Status | Meaning | Who moves it on |
| Open | Waiting for the designer's reply | The designer replies |
| Resolved | The designer says it is fixed | The reviewer closes or sends back |
| Disputed | Sent back as not fixed | The designer replies again |
| Closed | Finished | Nobody |

The lists can also show **In progress** or **On hold** for a comment in that state.

## Answering a comment

Only the designer the comment was given to can answer it. The comment page shows **How this comment is closed** and **Your next step**.

1. If there is no corrected revision yet, press **Upload corrected revision**. Reserve a new code, upload the file and attach it.
2. Return to the comment.
3. Choose it under **Corrected revision**.
4. Write **Your reply**, up to 10,000 characters, saying what you changed.
5. Press **Send reply**.
6. Press **Mark resolved**.

The corrected revision must be a different revision of the same drawing, reserved and uploaded by you, with a file. A reply without it is not accepted. Remember to submit the corrected revision and have it sent to the owner in a new package.

## Closing or sending back

Only the reviewer who is assigned to the comment can decide.

- Press **Close comment** if the correction is right.
- Otherwise, under **Not fixed? Send it back**, write **What is still wrong** and press **Send back**.

| Message | What to do |
| The reply was not accepted. | Choose the corrected revision and try again |
| Your current role or project access does not allow this action. | The step belongs to another person |
| The comment changed. | Refresh and read its current state |

Designers and reviewers get a notice inside the system when it is their turn.

## The comment inbox

Open **Design**, then **Comments**. It lists the comments you may see, 25 to a page, with **Next page** for older ones. **Download CSV** saves the list. **Print register** opens a printable page; press **Print or save as PDF**. Downloads and prints are written to the activity log.

## Technical sign-off

The assigned reviewer opens the drawing, presses **Record technical sign-off** and confirms in **Confirm design decision**. It needs all of these.

- The revision was submitted by the designer.
- It is in a package the owner recorded as received, and you are one of its reviewers.
- The drawing has no major comment that is still not closed, on any of its revisions.

If the package has not been sent, the page says **Not sent to the owner yet** and offers **Go to transmittals**. A sign-off is recorded once and there is no button to withdraw it.

## The chief executive's decision

Open the drawing from Home, or open **Design**, then **CEO decisions**. The list shows each revision waiting, who signed it off and when. Press **Open exact revision history**.

1. Check the drawing, the comments and the sign-off.
2. Press **Approve**, or write a **Rejection reason** and press **Reject**.
3. Confirm.

The reason is required only for a rejection and can be up to 2,000 characters. The person who signed off technically cannot also decide. The designer who submitted the revision is notified.

> Approval and rejection cannot be undone. After approval the drawing can no longer be edited or deleted, though new revisions can still be added while the discipline is open. After rejection the designer reserves a new revision and the route starts again.

| Message | What to do |
| Enter a reason before rejecting this revision. | Write the reason |
| This revision changed. | Refresh the page and try again |
| This decision is not available for your current project access. | Check your role. The signer cannot decide the same revision |
| The decision could not be accepted. | Check that the technical sign-off is done |

## Design readiness and freezing

**Design readiness** is on the Drawings page. It is shown only to people who can see all five disciplines. Each discipline is **Open**, **Frozen**, **Needs review** or **Not configured**. Not configured means no lead has been named. Needs review means it was frozen but no longer matches the register.

To freeze, press **Freeze package** and confirm. The Owner chief executive or the Consultant Project Director can do it. The discipline needs both of these.

- The latest revision of every drawing is approved and has a file.
- No major comment is left open or waiting to be closed.

Once frozen, the discipline takes no new drawings or revisions, and its drawings cannot be edited. The tender gate opens when all five disciplines are frozen and match the register. See [Publishing a tender](publish-tender).

### When a discipline will not freeze

The page shows a box headed Why, then the discipline name, then won't freeze. It names each drawing, with links **Open the drawing** or **Open the comment**.

| Reason | Who acts |
| Waiting for the chief executive's decision | Chief executive |
| Latest revision not submitted yet | Designer |
| Latest revision was rejected | Designer uploads a correction |
| Latest revision still in technical review | Reviewer |
| A major comment is not closed | Designer and reviewer |

### Reopening a frozen discipline

Only the Owner chief executive can reopen. Press **Reopen package**, write the reason, up to 2,000 characters, and press **Reopen discipline**. The reason stays in the decision history. The tender gate locks again until the discipline is refrozen.

## Following the work

| Page | What it shows | Export |
| Approval log | Every chief executive decision, newest first, with signer, decider and reason. Up to 500 | Download CSV |
| Review times | Days from the owner's receipt to the decision, by discipline: decided, average and longest | Print or save as PDF, and Download CSV |
| Design progress | Drawings approved, in review, waiting for the CEO, needing resubmission, open comments and average review time | No |
| Team workload | Each person in your company: comments to answer, comments to close and reviews waiting | No |

**Team workload** is open to the owner's chief executive and Project Manager and to the Consultant Project Director. Each sees only their own company's people.

## Site notes on a drawing

Site notes warn the site engineer about something on a revision. The design discipline engineer and the Resident Engineer can add them; others may only read. Choose a category (Coordination, Tolerance, Sequence, Safety, Missing information or Other), a title of up to 120 characters and a text of up to 2,000. Press **Pin on the drawing** if you want a spot, then **Add note**. To remove one, press **Withdraw**, give a reason of up to 500 characters and press **Withdraw note**. Site notes are not review comments and do not block anything.

## Worked example

A reviewer finds that a stair is too narrow. He pins a **Major** comment on revision P01. The sign-off is now refused. The architect uploads P02, replies that the stair was widened and presses **Mark resolved**. The reviewer checks P02 and presses **Close comment**. P02 is submitted and sent in a new transmittal. Once it is received, the reviewer presses **Record technical sign-off**, and the chief executive presses **Approve**. When every architectural drawing is approved, the package is frozen.

## Common questions

### I closed the comment. Why is the old revision not approved?

Closing a comment does not approve anything. Sign-off and approval are separate steps on the corrected revision.

### Why do I not see Approve?

The revision must be signed off first, you need the chief executive role for that discipline, and you must not be the person who signed it off.

### Who is told when something waits for them?

Notices appear inside the system, under **Design notices** and on Home. See [Troubleshooting](troubleshooting) if something you expect is missing.
`;

export const MORE_DESIGN_EN: Record<string, string> = {
  drawings,
  transmittals,
  "review-approval": reviewApproval,
};
