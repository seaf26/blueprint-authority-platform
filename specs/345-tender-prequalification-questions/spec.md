# Pre-qualification questions on a tender

## Requirement

The owner can ask every contractor the same set of structured questions as part of pre-qualification. Examples: years in business, Federation grade, similar projects, key staff, equipment, ISO, safety record, turnover and work in hand. The technical evaluator reads the answers next to the evidence documents and still decides Pass or Fail by hand (owner answer, 9 Dec: "Add questions, evaluator decides").

Nothing is scored. Nothing new blocks a submission or a decision.

## Acceptance criteria

- **Setting the questions:** the owner's procurement manager for the tender, at `/dashboard/tenders/{tenderId}/questions`, reached by the "Pre-qualification questions" button on the tender page.
  - **Starting list.** They can start from a suggested list of 10 questions in English and Arabic, then add, change, reorder or remove questions (up to 40).
  - **Each question has:**
    - English and Arabic text;
    - an answer type: text, number, yes/no, one choice, or table;
    - a required flag;
    - an optional hint in each language.
    - A choice question needs 2–12 choices; a table needs 1–8 columns.
  - **Version check.** Saving is version-checked: an out-of-date version gets 409.
  - **When the questions lock.** They can be set on a published tender until the first contractor submits pre-qualification. From then on they are fixed (409 "LOCKED") so that every contractor answers the same list. Publishing a tender is one step with no draft, which is why the questions are set after publishing and not during set-up.
- **Answering:** a contractor registered for the tender, on its pre-qualification page.
  - The questions appear under the evidence documents, and the contractor can save answers as often as it likes.
  - Numbers must be plain numbers. Thousands separators are accepted on the page.
  - Text answers are limited to 2,000 characters and table cells to 300; a table takes up to 30 rows.
  - The page lists the required questions still unanswered. That list is information only: the submit step and its evidence rules are unchanged.
  - Answers are fixed while the latest submission is under review or after it passed. They open again after a Fail, for a resubmission.
- **Evaluating:** the technical evaluator, on the tender's evaluation page, sees each registered contractor's latest answers, with tables shown as tables. For each contractor it also shows:
  - how many required questions are unanswered;
  - when it last submitted;
  - whether its answers changed after that submission.
- **Access**
  - The procurement manager's route, the contractor's route and the evaluator's route each refuse the other roles (403).
  - A person with no role on the tender gets 404.
- **Languages:** everything is in English and Arabic.

## Not changed

- **Pinned contract file.** `contracts/openapi/phases/tender.yaml` is not touched. The new routes are in `contracts/openapi/tender-prequalification-questionnaire.yaml`.
- **Existing steps.** The existing pre-qualification submit, evaluate and bid eligibility steps are not changed.
- **Scoring.** No weights or pass marks. Whether answers should ever be scored is left to the owner.

## Built

- **API**
  - Questions and answers logic: `QuestionnaireValues` (types, checks, starting list) and `TenderPrequalificationQuestionnaire` (who may do what, locking, versions).
  - Tables `tender_prequalification_questionnaires` and `tender_prequalification_answers`.
  - Routes, all under `/api/v1/tenders/{tenderId}/prequalification/`:
    - GET/PUT `questions`
    - GET/PUT `answers`
    - GET `evaluation/answers`
  - Unit tests: 3 tests, 42 assertions.
- **Web**
  - `lib/tender/prequal-questions.ts`
  - `server/tender-prequal-questions.ts`
  - Same-origin routes `api/tenders/[tenderId]/prequalification-questions` and `prequalification-answers`
  - The owner's `questions` page and editor
  - The contractor's `prequal-answers.tsx`
  - The evaluator's `prequal-answers-review.tsx`

## Checked (9 Dec, practice data)

- **Practice tender.** A new tender, TND-20261209-002 "External works and landscaping", was published on the New Cairo practice project through the API. Sahm and Qantara registered for it.
- **Procurement manager (Sherif Ashour), in Arabic:**
  - loaded the starting list;
  - added an 11th required yes/no question ("mobilise within 14 days?");
  - saved.
  - A stale version got 409. A choice question with one choice got 422.
- **Sahm director, in Arabic:**
  - answered part of the list and saved;
  - the "still to answer" line then listed the 2 required questions left blank.
- **Qantara:**
  - answered everything through the API;
  - a word in a number answer got 422.
- **Evaluator:** saw both contractors, with Qantara's tables and Sahm's "2 required unanswered".
- **Lock.** After Qantara submitted pre-qualification:
  - the questions locked (409 LOCKED);
  - Qantara's answers locked;
  - Sahm, which had not submitted, could still edit.
  - The evaluator saw Qantara's submission time.
