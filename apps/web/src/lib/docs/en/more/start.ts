export const MORE_START_EN: Record<string, string> = {
  introduction: `
## One project from start to finish

This walk-through follows one building from the first day to the last payment. At each step it says who acts, where they act, and who waits for them next. Your own job is only a few of these steps. Knowing the steps before and after yours tells you why something is not ready yet.

### Before the project exists

Each company needs an account and at least one company administrator. The administrator invites colleagues from **Company members** and then gives them roles from **Role access**. A person with an account but no role can sign in and sees almost nothing. See [Setting up your company](company-setup).

Three roles should be in place on the owner's side before anything else.

- **Chief Executive (CEO)** or **Project Manager** given for the whole company, so that someone can create projects.
- **Document Controller** and **Technical Reviewer**, so that drawings can be received and reviewed.
- **Chief Executive (CEO)**, the only person who approves a drawing, awards a tender and signs the contract for the owner.

### Stage 1: the project is created

1. The owner's CEO or Project Manager opens **Projects**, presses **Create project**, types the project name and presses **Create project**.
2. The same person opens the project Overview, presses **Edit details** on the Project profile card and records the type, location, budget and areas.
3. The owner's Project Manager appoints the design consultant on the **Design Consultant** panel of the Overview.

Next in line is the consultant's company administrator, who gives the consultant's people their roles on this project.

### Stage 2: design

1. The consultant's project director names one lead for each of the five disciplines on the **Design team** panel.
2. Design engineers register each drawing and upload its revision.
3. The designer submits the revision.
4. The consultant's document controller issues a transmittal, which is the formal covering letter that sends drawings to the owner.
5. The owner's document controller records receipt and assigns reviewers.
6. The owner's technical reviewer raises comments. The consultant answers them. The reviewer records the sign-off.
7. The owner's CEO approves or rejects the revision.
8. When every drawing in a discipline is approved and every Major comment is closed, the consultant's project director freezes the discipline.

All five disciplines must be frozen before a tender can be published. See [Drawings and revisions](drawings), [Transmittals](transmittals) and [Review and approval](review-approval).

### Stage 3: tender

1. The owner's procurement manager prepares the tender package: documents, bill of quantities, dates and conditions, then publishes it.
2. A contractor's contracts manager registers the company and sends the prequalification answers.
3. The owner's technical evaluator reviews prequalification.
4. Bidders ask questions. The owner answers them and may issue a numbered addendum that changes the package.
5. The contractor's estimator prices the bill of quantities and submits a sealed bid.
6. After the deadline, the committee attends the opening session and the bids are opened.
7. Technical scores and prices are recorded, and the owner's CEO approves the award.
8. The contractor director accepts or declines the Letter of Award.

Nobody on the owner's side can read a sealed price before the opening. See [Publishing a tender](publish-tender), [Pricing and submitting a bid](bidding) and [Bid opening and award](opening-award).

### Stage 4: contract

1. The owner's procurement manager creates the contract draft from the accepted award: commercial terms and priced bill of quantities.
2. The inspection response times for the contract are set.
3. The owner's CEO and the contractor director both sign. The contract then becomes Active.
4. The owner's Project Manager appoints the consultant who will supervise the works.
5. That consultant's administrator gives the site supervision roles, and the contractor's administrator gives the site roles.

See [Contract and signing](contract).

### Stage 5: handover and programme

1. The Resident Engineer records the site handover and attaches its evidence.
2. Three people sign: the owner's Project Manager, the contractor's Site Manager and the Resident Engineer. The site opens only after all three.
3. The contractor's Site Manager submits the programme. The Resident Engineer or the Planning Engineer reviews it.

See [Site handover and programme](handover-programme).

### Stage 6: the daily work on site

| Record | Who writes it | Who answers it |
| Inspection request | Contractor site engineer | Resident Engineer sends it, supervision site engineer grades it |
| Question (RFI) | Contractor site engineer | The consultant |
| Non-conformance (NCR) | Resident Engineer | Contractor Site Manager |
| Daily report | Contractor site engineer | Read by the supervision and owner side |
| Meeting minutes | Resident Engineer | The contractor completes its actions |

An inspection is graded A to D. Only quantities graded A or B can be claimed. See [Inspections](site-inspections), [Quality records](site-quality) and [Daily work](site-daily-work).

### Stage 7: payment

1. The contractor's site engineer sends a payment claim for accepted quantities.
2. The Quantity Surveyor measures and certifies.
3. The Resident Engineer certifies. This starts the contract's payment period.
4. The owner's CEO or Finance approves payment.
5. Finance records each payment instalment with its evidence.
6. The contractor director confirms the money arrived.

See [Payments](payments).

### Stage 8: completion

The Resident Engineer issues the completion certificate and the owner's CEO countersigns it. Defects found during the defects period are recorded, corrected and closed. See [Changes and completion](changes-completion).

## How to tell what is waiting on you

- Open **Home**. The list **Your tasks today** shows the records that need you, with late items first.
- Open the bell for news about your projects.
- If a button is refused, read the box **Why you can't do this yet**. It names who can fix it.

## Common questions

### Why can I see the project but not the button?

Seeing and doing are separate. A button appears, or works, only when your role includes that action and the record is in the right state. Check [Roles](roles).

### Can one person do two jobs?

Yes, a colleague can hold several roles. A company administrator cannot give a role to themselves, so a second account is needed if the administrator also works on projects.

### Can we go back a stage?

Issued records are not edited or removed. A correction is a new revision, version or addendum, and the old one stays in the history.

## Words used in this walk-through

| Word | Plain meaning |
| Discipline | One branch of design: Architectural, Structural, MEP, Low current or Civil. |
| Revision | A new version of a drawing. The older ones are kept. |
| Transmittal | The formal letter that sends drawings from the consultant to the owner. |
| Freeze | Locking a finished discipline so the tender is priced on fixed drawings. |
| Addendum | A numbered change to a tender after it was published. |
| Bill of quantities | The priced list of work items. |
| Letter of Award | The owner's offer to the winning contractor. |
| Payment claim | The contractor's request to be paid for accepted work. |

## Where work usually gets stuck

- **Nobody can receive the drawings.** The owner has not given anyone the Document Controller role.
- **A discipline will not freeze.** A drawing is not approved yet, or a Major comment is still open. The page lists each one with a link.
- **The tender will not publish.** A design package is not frozen, a required document is missing or the dates are out of order.
- **The bids will not open.** The bid deadline or opening time has not passed, or too few committee members have checked in.
- **The contract cannot be signed.** A price is missing, the commercial terms are incomplete or the inspection response times are not set.
- **The site will not open.** One of the three handover signatures is still missing.
- **A claim is refused.** The quantity is more than what was accepted, or the inspection was graded C or D.
`,

  "sign-in": `
## The sign-in page in detail

The sign-in page is headed **Sign in** and asks for **Email** and **Password**. Press **Sign in**. While it works the button reads **Signing in…**.

| What you see | What it means | What to do |
| Check your email and password, then try again. | The email or password was not accepted. | Retype both. Check the keyboard language and Caps Lock. |
| Sign-in is temporarily unavailable. Please try again shortly. | The system could not be reached. | Wait a little and try again. Your password is not the problem. |
| Check your email | Two-step sign-in is on for you and a code was sent. | Type the code under **Sign-in code** and press **Confirm**. |

> The code step appears only when two-step sign-in is in use. Most accounts today go straight in after the password.

If a code does not arrive, check the junk folder, then press **Send a new code**. The page may ask you to wait some seconds first. **Back** returns you to the email and password boxes.

## Your first visit, with an invitation

1. Open the invitation email and press its link.
2. The page **Set your password** opens.
3. Type a password under **Password** and again under **Confirm password**.
4. Press **Create my account**.
5. When you see "Your account is ready. You can now sign in.", go to the sign-in page.

| Message on this page | Cause and fix |
| This invitation link is incomplete. Open the link from your invitation email. | The link was cut while copying. Open it straight from the email. |
| This invitation has expired. Ask your company administrator to send a new one. | Ask the administrator to press **Send a new link**. |
| This invitation link is not valid. It may already have been used or replaced. | Use the newest email. A new link cancels the older one. |
| This email address already has an account. Use Forgot your password on the sign-in page. | You already have an account. Reset the password. |

## Your first visit, with a temporary password

A contractor invited to a tender receives a temporary password by email. After the first sign-in the page **Choose your own password** appears. Set a new password, then sign in again with it. The company is then asked for **Your company details**: the name in English or Arabic, optional phone, address and logo, then **Save and continue**.

## Password rules

- At least 12 characters, with letters and numbers.
- The two boxes must match.
- When you change it from your account, the new one must differ from the current one.
- Do not reuse the password of another service and do not share it. Each person has their own account, and every action is recorded under that person's name.

## Forgotten password

1. On the sign-in page press **Forgot your password?**.
2. Type your sign-in email and press **Send reset link**.
3. The page says "If that address has an account, a reset link is on its way." It says this for every address, on purpose.
4. Open the link in the email. On **Choose a new password**, type it twice and press **Save new password**.

Changing the password this way signs you out on every device. If the page says the reset link is not valid or has expired, ask for a new one. If it says there were too many attempts, wait a minute.

## Account settings

Open the menu on the side and press your name at the bottom. The page **Account & settings** has these parts.

| Part | What it shows or does |
| Company account | Your account name and company ID, useful when you ask for help. |
| Current access | Each role you hold, where it applies, its permissions and the date it is effective until. |
| Preferences | **Language**, **Appearance and layout** and **Daily email summary**. |
| My signature | The picture of your signature used on printed forms. |
| Sign-in and security | Change password, two-step sign-in when offered, and **Sign out**. |

### Change your password while signed in

1. Type **Current password**.
2. Type **New password** and **Confirm new password**.
3. Press **Change password**.
4. All sign-in sessions end. Press **Sign in again** and use the new password.

### My signature

Your signature prints on the paper forms, on the line of each step you do. It is a picture on printouts only and does not replace any confirmation inside the system.

1. Choose **Draw**, or **Upload a photo or scan**.
2. To draw, sign inside the box with mouse, finger or pen. **Clear** starts again.
3. To upload, sign on white paper with a dark pen and take a flat, clear photo, then press **Choose image**. The background is removed in your browser. Use the **Background removal** slider and **Ink colour** if needed.
4. Look at the review, then press **Accept and save**.

**Remove my signature** deletes it. Only PNG or JPEG photos can be read.

## Signing out

Press **Sign out** beside your name at the bottom of the side menu, or on the account page. Always sign out on a shared or borrowed phone or computer. Signing out also clears unfinished form drafts and saved AI chats kept on that device.

## If something is wrong after signing in

| Problem | Likely reason | What to do |
| Home is almost empty | You have no role yet, or the role ended. | Ask your company administrator. |
| A project is missing | Your role is on another project, or your company is not on it. | Ask which project the role was given on. |
| You are sent back to sign in | The session ended. | Sign in again, then repeat the last action if it was not saved. |

## Two-step sign-in

Where it is offered, a card **Two-step sign-in** appears under **Sign-in and security**. After your password a 6-digit code is emailed to finish signing in. To turn it off you are asked to prove it is you: press **Email me a code**, type it under **Code from your email** and press **Turn off**. A billing administrator may require it for everyone in the company, and then it stays on for each person. Platform administrators always have it. If you do not see the card, it is not in use for you and there is nothing to do.

## Keeping your account safe

- Use your own work email. A shared mailbox lets other people reset your password.
- Never send your password or a sign-in code to anyone, including a colleague who says they need it to help.
- The system records each action under the signed-in account. If a colleague needs to act, ask for their own account and role.
- If you think someone knows your password, change it at once. Changing it ends every sign-in.
- Tell your company administrator when a phone with your session is lost.

## Common questions

### Can two people share one account?

No. Records, signatures and approvals are tied to one person.

### Can I change my sign-in email?

There is no field for this on the account page. Ask your company administrator, who can invite the new address as a new account and give it the roles.

### Why did the invitation link stop working?

Invitation links expire, and a newer invitation replaces the older one. Ask for **Send a new link**.
`,

  "finding-your-way": `
## Home, part by part

**Home** is the first page after sign-in. It is built from your own roles, so two people see different pages. Parts with nothing to show are left out.

| Part | What it shows |
| Heading and today sentence | The first late item, or the first one due soon, as a link. |
| Waiting on you | How many records need your action. |
| Late | Those already past their date. |
| Due in 3 days | Those coming due. |
| Projects | How many projects you can open. |
| Your tasks today | The list itself. **Show more** opens the rest. |
| My projects | One card for each project. |
| AI helpers | Shortcuts to the AI tools you can use, only when AI is on. |
| In numbers | Small charts of what waits on you and your recent actions. |
| Where you left off | Forms you started and did not send. |
| Your last actions | What you did recently, newest first. |

Attendance and site stores cards appear too for people who use those.

### The task list

Each row has a status, the record as a link, its detail and its kind. Press the title to go straight to the record. Rows are grouped by the kind of job, for example inspection requests to take, NCRs to answer, RFIs to answer, contracts to sign, programmes to review, payment claims to certify or approve, tender deadlines, transmittals to receive or review, and drawings awaiting your decision.

If the page says that some lists could not be loaded, reload after a moment. Do not assume there is nothing waiting.

### Project cards

A card can show location, site area, floor area and, for the owner company only, the budget. It shows the stage as a step out of 5, links to the parts you can open, and figures such as drawings approved, open comments, payment certificates, open NCRs, open RFIs, open risks and inspections passed first time. **Not shared with you** means the figure exists but your role does not read it. It does not mean zero. **No active contract yet** means there is nothing to count. Press **Open project** to enter.

### Unfinished forms

A half-filled form is saved on the device you are using for 7 days. Under **Where you left off**, press **Carry on** to continue, or **Discard** to delete the draft. A draft is not sent to anyone and does not appear on another device. Signing out clears drafts.

## The side menu

The same menu is on every page.

- At the top: **Home**, **Projects**, your own tender lists and the **Library** of work items and rates, when your role has them.
- In the middle: the stages of the chosen project: **Overview**, **Design**, **Tender**, **Contract**, **Site**, **Payments**, **Records**.
- At the bottom: company pages such as **Company members**, **Company profile**, **Role access**, **Subscription** and **Help and guides**.

A page you cannot open is normally not listed. Someone who reaches a project only through a tender sees only the tender. Someone with a role on one contract sees that contract, its site and its payments.

### Choosing the project and contract

The bar at the top shows where you are. Press **Choose project**, type in **Find a project**, and pick one. **View all projects** opens the full list and **Clear project choice** removes the selection. If you have only one project it is chosen for you. Contract, Site and Payments pages need a contract: pick it under **Contracts in this project**.

## Search

Press the search box, or press Ctrl and K together. You can:

- jump to a page of the open project;
- pick an item under **Things to do**, such as writing the daily report, adding a risk, submitting a bid or finding a project document;
- search drawings, comments and transmittals for your words.

The project search needs 2 to 100 characters, shows the first 20 matches and only records you can open. Add words to narrow it.

## The Create button

**Create** opens a short list of things you may start now. On a phone it is a round button in the bottom corner. Items appear only when your role allows them.

| Item | Who usually sees it |
| New project | Owner CEO or Project Manager. |
| New tender | Owner procurement manager. |
| Inspection request, Question (RFI), Shop drawing, Daily report | Contractor site staff with that right. |
| Meeting minutes | The Resident Engineer. |
| Site form, Task for the team, Risk, Change request, Concrete pour, Inspection and test plan | Site team of consultant and contractor. |
| Payment claim | Contractor site engineer. |
| Programme | Contractor Site Manager. |
| Site handover file | The Resident Engineer. |
| Tender question | Contractor tender team. |

If site items are missing and you see "Choose a contract in the place bar to create site records.", pick the contract first.

## Notifications

The bell shows the number unread. Open it to read the latest, press a line to open the record, use **Mark all as read**, or **See all notifications** for the full list. Examples are being added to a project, a new drawing revision or comment, a team chat message, and someone waiting on you. A line that begins **URGENT** was sent with the urgent button. You can switch the chat sound on or off in the same place.

## Language and appearance

The language button switches between English and Arabic, and the layout turns right to left in Arabic. Your choice wins over the project's language.

The appearance button opens **Preferences**. You can choose **Theme mode** (Light, Dark, System), **Colour theme** (Classic, Brutalist, Soft Pop, Tangerine, Ocean Blue, Emerald, Royal Violet, Rose, Fuchsia, Nile Teal, Desert Gold, Copper, Blueprint), **Corners**, **Sidebar colour**, **Fonts**, **Page layout** and how the menu behaves. **Reset preferences** returns to the defaults. The look is saved to your account and follows you to another device.

## Daily email summary

Off until you turn it on, in your account page. It is one email a day per project at 8:00 in the project's time zone, only when something is new or waiting, in English and Arabic. It holds counts, notification titles and a link, and may add a short warning sentence about late NCRs, slow inspections or unanswered RFIs. It never contains comment text, prices or bid details. If your account has no email address it cannot be turned on.

## Documents

**Records**, then **Documents**, is the register of the project's tender source files: bill of quantities, conditions, specifications and penalty rules. It is managed by the owner's procurement manager. Others may see a message that the documents could not be loaded; the files meant for you are on the tender, drawing or site page concerned.

## When you are blocked

A box headed **Why you can't do this yet** names what is missing. **Fix it** takes you to the right page if you can do it. Otherwise it names who can, and they are told when you press the action, at most once a day. Outside working hours (Sunday to Thursday, 08:00 to 17:00 project time) the reminder waits for the next working morning. **Urgent — alert now** sends it at once and also posts it in the team chat where there is one. If it says nobody has the role, ask your company administrator to give it.

## A simple daily routine

1. Open **Home** and read the sentence about today.
2. Work through **Your tasks today**, late items first.
3. Open the bell and clear what you have read.
4. Check **Where you left off** for half-filled forms.
5. Before leaving a shared device, press **Sign out**.

## Common questions

### A menu item my colleague has is missing for me

Menus follow roles. Ask your company administrator which role your colleague holds on that project.

### The page says it could not load

Press **Try again** or reload. A temporary problem does not change any record.

### The page is in the wrong language

Use the language button. Printed forms stay bilingual whatever you choose.
`,

  "company-setup": `
## Who may set up the company

Two marks on an account are separate from project roles.

| Mark | What it allows |
| Company administrator | Invite colleagues, give and end roles, change the company profile, logo and paper layout. |
| Billing administrator | See the **Subscription** page. |

One person can hold both. Neither mark by itself lets you work on a project.

## Company members

Open **Company members**. Only a company administrator can manage this page. Others see **Company administrators only**.

### Invite a colleague

1. Under **Invite a colleague**, type the **Email address**.
2. Type **Name or job title**. This is the name people will see on records.
3. Tick **Company administrator** or **Billing administrator** only if the person should have it.
4. Press **Send invitation**. You see "Invitation queued for" followed by the address.

"That email address is already registered or invited elsewhere." means the address already has an account or another company invited it. Use a different work email.

### The accounts table

It lists **Name**, **Sign-in email**, **Company roles**, **Status** and **Account ID**. The ID has a copy button and is needed only for unusual cases.

### The invitations table

| Status | Meaning | What you can do |
| Waiting | Sent, not yet used. | **Send a new link** or **Cancel invitation**. |
| Accepted | The person has an account. | Give roles. |
| Cancelled | You withdrew it. | Send a fresh invitation if needed. |
| Replaced | A newer link took its place. | Tell the person to use the newest email. |

Under the table, **Grant project, tender or contract access** takes you to Role access.

## Give roles

Open **Role access**. The page is headed **Give a role**.

1. **Colleague**: choose one or more people.
2. **Role**: choose one role. Only roles that fit your company type are offered.
3. **Where**: choose one or more places, grouped as **Whole company**, **Projects**, **Tenders**, **Contracts**. Only places your company takes part in are listed.
4. **Valid until**: one year ahead by default, five years at most.
5. **Note (optional)**: why the role was given.
6. For a **Supervision Site Engineer**, tick the disciplines: Architectural, Structural, Mechanical, Electrical, Plumbing, or the combined **MEP** tick. Without a discipline no inspection request reaches the person.
7. Press **Give role**, or the button that gives several roles at once.

A place where the person already holds the role is marked **Already has this role** or **Covered by the whole-company role**. For a site engineer you can change disciplines with **Update disciplines**.

### Results when giving several

| Result | Meaning |
| Given | Done. |
| Not allowed here | Your company may no longer take part in that place. |
| Already sent | The request was sent before. Check the list. |
| Not accepted | Something in the request was not valid. |
| Not confirmed | Check the list below before trying again. |
| Not sent | It was skipped. |

**Try the ones that failed again** repeats only the failures.

### Rules for administrators

- You cannot give a role to yourself. Invite a second account if you also work on projects.
- You can give roles only to people of your own company.
- A role on one project, tender or contract does not apply to another.
- A whole-company role also covers projects and contracts that come later.
- Roles for design or site supervision can be given only while your company holds the matching appointment, and supervision roles also need an Active contract.

### Change or end a role

Under **Roles already given**, you can shorten a role or remove it. A role also ends by itself on its date. Removing access does not delete anything the person wrote. Their name stays on past records.

An owner company also has a switch, **Committee members can use the AI price review**.

## Company profile and logo

Open **Company profile**. Everyone in the company can read it. Only a company administrator can change it.

### Logo

Press **Upload logo**, **Replace logo** or **Remove logo**. Use PNG, JPEG or WebP, 512 KB at most. A wide logo on a white or clear background prints best. If there is no logo, the company name prints instead.

### Paper layout

| Setting | Choices |
| Your logo | Standard (consultant left, owner right), Left, Centre, Right. |
| Logo on the other side | None, the owner's logo, the consultant's logo, the contractor's logo. |

Press **Save layout**. With your logo in the centre no second logo prints. The second logo prints only on contract papers. The layout follows the company of the person who prints, so your partners' copies follow their own setting.

### Letterhead details

Fill **Company name (English)**, **Company name (Arabic)**, **Address**, **Phone**, **Email** and **Website**, then press **Save details**. They print at the top and bottom of site forms such as the daily report. If you see a message that someone else changed the profile, the page reloads; check and save again.

## Subscription

Only a billing administrator sees it, and only after the platform has recorded a subscription. The page is for reading only: renewal is arranged with the platform administrator, and online payment is not available.

It shows the **Plan**, price, **Current period**, days left and **Change access**: Active, Grace period, Not started, Expired or Unavailable.

When access ends, your company cannot make changes in Contract, Site and Payments, including consultant appointments, inspection requests, daily reports, claims and completion records. Reading records and files, tender work, design work and team chat stay available. Other companies on the project are not affected, and nothing is deleted.

This money is between your company and Blueprint Authority. It never appears in a project's claims or payments.

## A sensible first-week checklist

1. Fill the letterhead details and upload the logo.
2. Invite everyone who will use the system, one account each.
3. Appoint a second company administrator so work does not stop when one is away.
4. Give whole-company roles only to people who really need every project.
5. Give the other roles on the exact project, tender or contract.
6. Ask each person to sign in and check that Home shows their work.
7. When someone leaves, remove their roles the same day.

## The invited contractor's first setup

A company that was invited to a tender by email starts differently. The first person signs in with a temporary password, chooses a new one, then sees **Your company details**. Enter the company name in English or Arabic, at least one. Phone, address and logo are optional. Press **Save and continue**. These details appear on bids and printed forms and can be changed later in **Company profile**.

## Messages on these pages

| Message | What to do |
| Only a company administrator can give roles to colleagues. | Ask your administrator, or ask to be made one. |
| Choose a colleague, a role and where it applies. | Fill all three. |
| You cannot give a role to yourself. | Ask a second administrator. |
| Choose an end date in the future, at most 5 years from today. | Correct the **Valid until** date. |
| Choose at least one discipline for this site engineer. | Tick a discipline. |
| There is no other active account in your company yet. | Invite a colleague first, then return. |
| This role could not be given here. | Check that your company is still on that project, tender or contract. |
| We could not confirm whether the role was given. | Reload and read the list before trying again. |
| The logo must be a PNG, JPEG or WebP image of 512 KB or less. | Save the logo smaller or in one of these types. |

## Common questions

### Who can make someone a company administrator?

The box is ticked when the person is invited. These pages offer no way to change it for an account that already exists.

### Can our administrator see another company's records?

No. The mark manages only your own people and profile.
`,

  "projects-team": `
## Create a project

Only someone in the owner company holding **Chief Executive (CEO)** or **Project Manager** for the whole company can do this. Open **Projects** and press **Create project**, or use **New project** from the Create button. The card is titled **Start a project record**.

| Field | Rule |
| Project name | Required, up to 160 characters. Use the name your partners will recognise. |
| Project dashboard language | Your own dashboard language, English or Arabic. |
| Timezone | Optional, for example Africa/Cairo. It decides working hours and report dates. |
| Country/region (display) | Optional, two letters such as EG. |
| Currency | Optional, three letters such as EGP. |

Press **Create project**. You see **Draft project created**. You receive your role on the new project. The type, budget and areas are not on this form; add them afterwards on the project Overview.

### If it is refused

| Message is about | What to do |
| You do not have project creation authority | Ask your administrator for the role on the whole company. |
| The country or currency code | Use two letters for the country and three for the currency. |
| The request key was already used with different details | Press the button again to start a new request. |
| The project could not be created | Retry. Then check the project list before creating it again. |

## The project profile

On the Overview, press **Edit details**. Only the owner's CEO or Project Manager can.

| Field | Rule |
| Project type | Residential, Commercial, Mixed use, Hospitality, Healthcare, Education, Industrial, Infrastructure or Other. |
| Location | City, district or address. |
| Budget envelope | Total budget, up to two decimals. Only the owner company sees it. |
| Currency | The currency of the budget. |
| Site area | Square metres above 0, up to two decimals. |
| Gross floor area (GFA) | Square metres above 0, up to two decimals. |

All are optional. Press **Save profile** or **Cancel**. If someone changed the profile while you were editing, the page refreshes; check and save again.

## Region and language

The card **Region and currency** lets the owner set country, timezone and currency, then **Save regional settings**. These change how things are shown, not the amounts themselves. A project language can also be saved; it is only the default for people who have not chosen one.

## Where a project stands

| Stage shown | Meaning |
| Design | Drawings are being made, reviewed and approved. |
| Ready for tender | The design is frozen. |
| Contract being drafted | The award was made and the contract is being prepared. |
| Contract signed | Both parties have signed. |
| Site works | Work is going on. |

A new project starts as a draft. In design, each discipline can read Not started, In progress, Blocked, Frozen or Out of date. Out of date means approved drawings changed after the freeze, so the discipline must be frozen again.

## Appoint the design consultant

Only the owner's Project Manager can do it, on the **Design Consultant** panel.

1. Under **Consultant company**, choose the company.
2. Set the end date if needed. It is two years ahead by default and five at most.
3. Press **Appoint**.

The appointment shows **Active**, **Expired** or **Ended**. **End appointment** stops it. After an appointment ends, that company's people can no longer do design work on the project, and past records stay.

> Appointing a company does not give anyone a role. The consultant's own administrator must then give roles to their people on this project.

## Name the discipline leads

The **Design team** panel lists Architectural, Structural, MEP, Low current and Civil. Only the consultant's project director can change them.

1. Under a discipline press **Choose a lead**.
2. Pick a colleague, then press **Assign lead**, or **Change lead** later.
3. The counter shows how many of the five have a lead.

If you see **Nobody to choose yet**, ask the consultant's company administrator to give a colleague the **Consultant Discipline Engineer** role on this project. The lead is needed before drawings of that discipline can be registered and before it can be frozen.

## Appoint the supervising consultant

This is a separate appointment, made for each contract. The owner's Project Manager opens the contract's **Appointments** page. The owner's CEO can view it but not change it. The contract must be Draft or Active, and the appointment takes effect only while the contract is Active. The default length is three years and the most is eight. The consultant may be the same company that designed the building or another one.

## Give and end roles for a team

Roles are given on the **Role access** page by each company's own administrator. See [Setting up your company](company-setup) and [Roles](roles). A role applies at one level.

| Level | Covers |
| Whole company | Every project, tender and contract of the company, including new ones. |
| Project | That project and its records. |
| Tender | That tender only. |
| Contract | That contract only. |

## The team a project needs

| When | Owner | Consultant | Contractor |
| Before design | Project Manager, CEO | Project director, discipline engineers | Nobody yet |
| Design review | Document Controller, Technical Reviewer | Document Controller | Nobody yet |
| Tender | Procurement Manager, evaluator, committee | Design Project Director for bidder questions and technical scores | Contracts Manager, Estimator |
| Contract | CEO, Procurement Manager | Nothing yet | Contractor Director |
| Site | Project Manager, Finance | Resident Engineer, site engineers, planner, Quantity Surveyor | Site Manager, site engineers |

## When something is missing

- No drawing can be registered: the consultant is not appointed, the person has no role, or the discipline has no lead.
- A transmittal cannot be received: the owner has no Document Controller on the project.
- Nobody can approve: the owner has no CEO role there.
- Nobody can take an inspection: the supervising consultant is not appointed, the contract is not Active, or the site engineers have no disciplines.
- A role cannot be given: the company is not part of that project, or the needed appointment has ended.

## A worked example of setting up a team

A developer starts a new school building. The developer's CEO creates the project, records the type as **Education** and enters the budget. The developer's Project Manager appoints an engineering consultant for two years. The consultant's administrator gives one engineer the **Consultant Project Director** role on the project, gives five engineers the **Consultant Discipline Engineer** role and one colleague the **Consultant Document Controller** role. The project director then names one lead for each discipline. On the developer's side, the administrator gives a Technical Reviewer and a Document Controller role on the same project. Design work can now start.

## Common questions

### I appointed the consultant but they see nothing

Their administrator has not given roles yet.

### Can I delete a project?

There is no delete button on these pages. Check the name before you create it.

### Who sees the budget?

Only people of the owner company. Consultants and contractors see the other profile facts.

### What happens to roles when a person changes job?

End the old role in **Roles already given** and give the new one. Past records keep the person's name.
`,
};
