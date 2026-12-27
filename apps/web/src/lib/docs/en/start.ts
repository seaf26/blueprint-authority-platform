export const START_EN: Record<string, string> = {
  introduction: `
# Introduction

Blueprint Authority keeps one construction project in one record, from the first drawing to the last payment. The owner, the consultant and the contractors work in the same system. Each company sees its own work, and each person sees only what their role allows.

This documentation follows the order of a real project. Every page says who does the job, what must be ready first, the steps, and what happens next.

## The project cycle

| Stage | What happens | Who leads | It can start when |
| Project | The project is created and the design consultant is appointed. | Owner | The companies are registered. |
| Design | Drawings are uploaded, sent to the owner, reviewed, approved and frozen. | Consultant | The consultant's team has roles. |
| Tender | Contractors prequalify, price the bill of quantities in sealed bids, and one is awarded. | Owner | Every design discipline is frozen. |
| Contract | The contract is drafted from the winning bid, signed, and a supervisor is appointed. | Owner and contractor | The award letter is accepted. |
| Handover | The three parties sign the site handover and the programme is approved. | Consultant | The contract is signed. |
| Site | Inspections, non-conformance reports, requests for information and daily reports. | Contractor and consultant | The site is open. |
| Payments | A claim is measured, approved, paid and receipt confirmed. | Contractor | Work has passed inspection. |
| Completion | Practical completion and the defects period. | Consultant and owner | The works are finished. |

## The three companies

- **Owner**: pays for the project. It approves designs, runs the tender, awards, signs and pays.
- **Consultant**: designs the project, then supervises the work on site.
- **Contractor**: registers for tenders, bids, builds, asks for inspections and claims payment.

> Each company manages its own people. One company never gives roles to another company's staff, and never sees another company's private records.

## Rules that hold everywhere

- A person acts only with a role that covers that company, project, tender or contract.
- Issued documents are not changed. A correction is a new revision or version.
- Sealed bids stay sealed until the opening session.
- Every important action records who did it and when.
- A link or a chat message never approves anything.

## Where to start

| If you are | Read first |
| New to the system | [Signing in](sign-in) and [Finding your way](finding-your-way) |
| A company administrator | [Setting up your company](company-setup) and [Roles](roles) |
| Designing | [Uploading drawings](drawings) and [Review and approval](review-approval) |
| Running a tender | [Work items and BOQ sheets](work-items-boq) and [Publishing a tender](publish-tender) |
| Bidding | [Prequalification](prequalification) and [Pricing and sending a bid](bidding) |
| Working on site | [Inspection requests](site-inspections) and [Daily work on site](site-daily-work) |
| Handling money | [Payments](payments) |
`,

  "sign-in": `
# Signing in

## How you get an account

There is no open registration page. You get an account in one of two ways.

- Your company administrator invites you by email. You open the invitation and set your password.
- An owner invites your company to a tender by email. The system creates the company account and sends a temporary password.

## Sign in

1. Open the website and press **Sign in**.
2. Type your email address.
3. Type your password.
4. Press **Sign in**. Your Home page opens.

## First sign-in with a temporary password

1. Sign in with the temporary password from the email.
2. Choose a new password when asked.
3. An invited company then fills in its company details. The logo is optional and can be added later.

## Forgotten password

1. On the sign-in page press the forgot password link.
2. Type your email address.
3. Open the email and choose a new password.

## Change your password

Open **Account settings** from your name at the bottom of the menu.

## Signing out

The sign-out button is on every page. Always sign out on a shared computer or a site phone that others use.

> Two people should not use one account. Records keep the name of the account that acted.

## If you cannot sign in

| What you see | What to do |
| Wrong email or password | Check the keyboard language and type again, or reset the password. |
| Too many tries | Wait a few minutes before trying again. |
| You sign in but see almost nothing | You have no role yet. Ask your company administrator. |
| No invitation email | Check the junk folder, then ask the administrator to resend it. |
`,

  "finding-your-way": `
# Finding your way

## Home

Home answers one question: what is waiting for you now. It shows today's tasks and items that need your decision, then each project's stage and figures.

| Role | What Home shows first |
| Owner chief executive | Project status, figures, drawings and awards to decide. |
| Technical reviewer | Transmittals and drawings to review. |
| Resident engineer | Inspections, information requests, non-conformance reports and claims. |
| Contractor site staff | Tasks from the site manager and anything returned for correction. |
| Contractor director | Award letters and contracts to sign. |

## The side menu

The menu is the same on every page. It has Home and Projects, then the open project with its stages, then your company. The stages are Overview, Design, Tender, Contract, Site, Payments and Records. The arrow next to a stage shows its pages. You only see links to pages you can open.

## The project Overview

The Overview says where the project stands: the stage, the main figures and a tile for each part. Press a tile to open its list.

## Search and quick create

- Press **Ctrl+K** to search for pages and actions, in English or Arabic.
- Press **+ Create** to start a new record. It offers only what your role allows.
- Records, then Documents, holds the tender papers: bill of quantities, conditions, specifications and penalty rules.

## Language

The language button at the top switches between English and Arabic. Arabic reads from right to left. Printed site forms stay bilingual.

## Appearance

The settings button changes the colour theme, corners and sidebar colour. The choice is saved to your account and follows you to any device.

## Notifications

The bell at the top lists what has happened that concerns you. Press an item to open the record.

## Daily digest email

1. Open **Account settings**.
2. Switch on the daily digest.

It is sent at 08:00 project time with counts and titles only. Nothing is sent when there is nothing new.

## Help inside the system

**Help and guides** has a short guide for your job with pictures, and this documentation. A job guide can be printed or saved as PDF.

## When something is blocked

An amber box says why an action cannot be done.

- If you can fix it, **Fix it** takes you to the right page.
- If only someone else can, the box names that person.
- In working hours, Sunday to Thursday, 08:00 to 17:00 project time, that person is told once a day. Outside those hours they are told at the next working time.
- Press **Urgent** to alert them at once. On contract pages the alert also appears in the contract chat.
`,

  "company-setup": `
# Setting up your company

The company administrator does this once, then keeps it up to date.

![Company menu: members, profile, role access and subscription](/help/company-admin-en.jpg)

## Invite your people

1. Open **Company**, then **Company members**.
2. Type the person's email address and their name or job title.
3. Tick Company administrator only if they should manage the company, or Billing administrator if they should handle the subscription.
4. Press **Send invitation**.

The person receives an email, sets a password and appears in the list. An invitation that was not used can be resent or cancelled.

## Give roles

A new person sees almost nothing until they have a role. See [Projects and team](projects-team) for the steps and [Roles](roles) for the list.

## Company profile and logo

1. Open **Company profile**.
2. Fill in the name and address.
3. Upload the logo and press **Save**.

Site forms and reports print with the logo from then on.

## Paper layout

The administrator chooses where the company's logo sits on printed papers, left, centre or right, and whether the other party's logo appears. A printed paper follows the layout of the company of the person printing it.

## Subscription

**Subscription** shows the plan and its end date. Each company pays for its own people.

## When someone leaves

1. Open **Role access**.
2. End each of their roles.

Their past records stay, with their name.

> Give each person only the roles they need. It keeps their menu short and protects the company's information.
`,

  "projects-team": `
# Projects and team

## Who does this

| Job | Who |
| Create the project | Owner project manager |
| Appoint the design consultant | Owner project manager |
| Give roles | Each company's administrator, for their own people |
| Name discipline leads | Consultant project director |

## Create a project

1. Open **Projects** and press **New project**.
2. Type the project name, for example the name and the district.
3. Check the language, time zone, country and currency.
4. Press **Create project**.
5. Add the project type and budget with **Edit details**.

The budget is visible to the owner company only. Deadlines and printed times use the project time zone.

## Give a role

1. Open **Company**, then **Role access**.
2. Under Give a role choose the colleague.
3. Choose the role. Read the full name: several roles start with the same word.
4. Choose **Where**: the whole company, one project, one tender or one contract.
5. Press **Give role**.

The person sees the new pages the next time they open the app.

> The Where box decides what the role covers, not the project shown at the top of the page. A role given for the whole company also covers new projects, tenders and contracts.

## Appoint the design consultant

1. Open the project **Overview**.
2. Find the Design consultant box.
3. Choose the consultant company and appoint it.

The consultant's people can then be given roles on the project. Until they have a role the project does not appear in their list.

## Set up the consultant team

The consultant's administrator gives:

- one person the role **Consultant Project Director**;
- the designers the role **Consultant Discipline Engineer**;
- one person the role **Consultant Document Controller**, to send transmittals.

## Name a lead for each discipline

1. The project director opens the project, then **Design**.
2. In the Design team box each discipline shows "No lead yet".
3. Choose a person for the discipline and press **Assign lead**.
4. Repeat for Architectural, Structural, MEP, Low current and Civil.

Only the named engineer can put drawings into that discipline. Fill all five: every discipline must be frozen before the tender.

## The owner's design team

The owner's administrator gives the technical reviewer role, the Document Controller role and the chief executive role on the project. Without them nobody can receive a transmittal or approve a drawing.

## If something is missing

| What you see | Why | What to do |
| Nobody to choose yet | No one has the discipline engineer role on this project. | Give the role and check Where. |
| No Assign lead button | You are not the project director. | Ask the administrator for the right role. |
| The project is not in your list | You have no role on it. | Ask your administrator. |
`,
};
