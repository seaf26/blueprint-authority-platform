<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Services\AccountSignatures;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Read-only registers behind the printed AMC logs (owner request 2026-12-08): every inspection request and every
 * contractor shop drawing submitted on a contract, with the consultant's result. The same people who read the site
 * forms of the contract read these (owner, awarded contractor, appointed consultant). Nothing here changes a record.
 */
final readonly class SiteRecordPapers
{
    private const LIMIT = 1000;

    public function __construct(private SiteForms $forms, private AccountSignatures $signatures) {}

    /** @return array{status:string,items?:list<array<string,mixed>>} */
    public function inspectionRequests(User $user, string $contractId): array
    {
        $contract = $this->forms->readableContract($user, $contractId);
        if ($contract === null) {
            return ['status' => 'inaccessible'];
        }
        $rows = DB::table('site_inspection_requests as ir')
            ->leftJoin('contract_work_items as item', 'item.id', '=', 'ir.contract_work_item_id')
            ->leftJoin('site_contractor_drawings as drawing', 'drawing.id', '=', 'ir.site_contractor_drawing_id')
            ->leftJoin('site_inspection_grade_ab_decisions as ab', 'ab.inspection_request_id', '=', 'ir.id')
            ->leftJoin('site_inspection_grade_c_decisions as gc', 'gc.inspection_request_id', '=', 'ir.id')
            ->leftJoin('site_inspection_grade_d_decisions as gd', 'gd.inspection_request_id', '=', 'ir.id')
            ->leftJoin('customer_accounts as submitter', 'submitter.id', '=', 'ir.submitted_by_customer_account_id')
            ->where('ir.contract_id', $contract->id)
            ->whereNotNull('ir.submitted_at')
            ->orderBy('ir.inspection_number')->orderBy('ir.submitted_at')->orderBy('ir.id')
            ->limit(self::LIMIT)
            ->get([
                'ir.id', 'ir.inspection_number', 'ir.location_grid', 'ir.activity', 'ir.discipline', 'ir.inspection_type', 'ir.state',
                'ir.submitted_at', 'ir.due_at', 'ir.inspection_window_start_date', 'ir.inspection_window_end_date',
                'ir.predecessor_inspection_request_id',
                'item.item_code', 'item.description as item_description', 'item.unit as item_unit',
                'drawing.drawing_number', 'drawing.title as drawing_title', 'drawing.series_revision as drawing_revision',
                'submitter.label as submitted_by', 'ir.submitted_by_customer_account_id as submitter_id',
                'ab.grade as ab_grade', 'ab.outcome_state as ab_outcome', 'ab.reason as ab_reason', 'ab.condition_description',
                'ab.inspected_at as ab_at', 'ab.inspected_by_customer_account_id as ab_by',
                'gc.reason as c_reason', 'gc.inspected_at as c_at', 'gc.inspected_by_customer_account_id as c_by',
                'gd.reason as d_reason', 'gd.inspected_at as d_at', 'gd.inspected_by_customer_account_id as d_by',
            ]);

        $names = $this->names($rows->flatMap(fn (object $row): array => [$row->ab_by, $row->c_by, $row->d_by])->filter()->unique()->values()->all());
        $signed = $this->signatures->imagesFor($rows->flatMap(fn (object $row): array => [$row->submitter_id, $row->ab_by, $row->c_by, $row->d_by])->filter()->map(fn ($id): string => (string) $id)->values()->all());
        $items = [];
        foreach ($rows as $row) {
            [$grade, $reason, $at, $by] = match (true) {
                $row->ab_grade !== null => [(string) $row->ab_grade, $row->condition_description ?? $row->ab_reason, $row->ab_at, $row->ab_by],
                $row->c_at !== null => ['C', $row->c_reason, $row->c_at, $row->c_by],
                $row->d_at !== null => ['D', $row->d_reason, $row->d_at, $row->d_by],
                default => [null, null, null, null],
            };
            $items[] = [
                'id' => $row->id,
                'inspectionNumber' => $row->inspection_number === null ? null : (int) $row->inspection_number,
                'resubmissionOf' => $row->predecessor_inspection_request_id,
                'workItem' => $row->item_code === null ? null : ['code' => $row->item_code, 'description' => $row->item_description, 'unit' => $row->item_unit],
                'drawing' => $row->drawing_number === null ? null : ['number' => $row->drawing_number, 'title' => $row->drawing_title, 'revision' => (int) $row->drawing_revision],
                'location' => $row->location_grid, 'activity' => $row->activity, 'discipline' => $row->discipline,
                'inspectionType' => $row->inspection_type, 'state' => $row->state,
                'window' => $row->inspection_window_start_date === null ? null : ['start' => (string) $row->inspection_window_start_date, 'end' => (string) $row->inspection_window_end_date],
                'submittedAt' => $this->iso($row->submitted_at), 'dueAt' => $this->iso($row->due_at),
                'submittedBy' => (string) ($row->submitted_by ?? ''),
                'submittedBySignature' => $signed[(string) $row->submitter_id] ?? null,
                'result' => $grade === null ? null : [
                    'grade' => $grade, 'reason' => $reason, 'decidedAt' => $this->iso($at), 'decidedBy' => $names[$by] ?? '',
                    'decidedBySignature' => $signed[(string) $by] ?? null,
                ],
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    /** @return array{status:string,items?:list<array<string,mixed>>} */
    public function shopDrawings(User $user, string $contractId): array
    {
        $contract = $this->forms->readableContract($user, $contractId);
        if ($contract === null) {
            return ['status' => 'inaccessible'];
        }
        $rows = DB::table('site_contractor_drawings as drawing')
            ->leftJoin('customer_accounts as submitter', 'submitter.id', '=', 'drawing.submitted_by_customer_account_id')
            ->leftJoin('customer_accounts as reviewer', 'reviewer.id', '=', 'drawing.reviewed_by_customer_account_id')
            ->where('drawing.contract_id', $contract->id)
            ->whereNotNull('drawing.submitted_at')
            ->orderBy('drawing.submitted_at')->orderBy('drawing.id')
            ->limit(self::LIMIT)
            ->get([
                'drawing.id', 'drawing.series_id', 'drawing.discipline', 'drawing.drawing_number', 'drawing.series_revision', 'drawing.title',
                'drawing.status', 'drawing.review_reason', 'drawing.submitted_at', 'drawing.reviewed_at',
                'submitter.label as submitted_by', 'reviewer.label as reviewed_by',
                'drawing.submitted_by_customer_account_id as submitter_id', 'drawing.reviewed_by_customer_account_id as reviewer_id',
            ]);
        $signed = $this->signatures->imagesFor($rows->flatMap(fn (object $row): array => [$row->submitter_id, $row->reviewer_id])->filter()->map(fn ($id): string => (string) $id)->values()->all());
        $items = [];
        $sequence = 0;
        foreach ($rows as $row) {
            $items[] = [
                'submittedBySignature' => $signed[(string) $row->submitter_id] ?? null,
                'reviewedBySignature' => $row->reviewer_id === null ? null : ($signed[(string) $row->reviewer_id] ?? null),
                'id' => $row->id, 'submittalNumber' => ++$sequence, 'seriesId' => $row->series_id,
                'discipline' => $row->discipline, 'drawingNumber' => $row->drawing_number, 'revision' => (int) $row->series_revision,
                'title' => $row->title, 'status' => $row->status, 'reason' => $row->review_reason,
                'submittedAt' => $this->iso($row->submitted_at), 'reviewedAt' => $this->iso($row->reviewed_at),
                'submittedBy' => (string) ($row->submitted_by ?? ''), 'reviewedBy' => (string) ($row->reviewed_by ?? ''),
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    /** @return array{status:string,items?:list<array<string,mixed>>} */
    public function rfis(User $user, string $contractId): array
    {
        $contract = $this->forms->readableContract($user, $contractId);
        if ($contract === null) {
            return ['status' => 'inaccessible'];
        }
        $rfis = DB::table('site_rfis as rfi')
            ->leftJoin('customer_accounts as submitter', 'submitter.id', '=', 'rfi.submitted_by_customer_account_id')
            ->where('rfi.contract_id', $contract->id)
            ->whereNotNull('rfi.submitted_at')
            ->orderBy('rfi.submitted_at')->orderBy('rfi.id')
            ->limit(self::LIMIT)
            ->get(['rfi.id', 'rfi.subject', 'rfi.question', 'rfi.state', 'rfi.submitted_at', 'submitter.label as submitted_by', 'rfi.submitted_by_customer_account_id as submitter_id']);
        $answers = DB::table('site_rfi_answers as answer')
            ->leftJoin('customer_accounts as responder', 'responder.id', '=', 'answer.responded_by_customer_account_id')
            ->whereIn('answer.rfi_id', $rfis->pluck('id')->all())
            ->orderBy('answer.issued_at')
            ->get(['answer.rfi_id', 'answer.answer', 'answer.requires_reinspection', 'answer.issued_at', 'responder.label as responded_by', 'answer.responded_by_customer_account_id as responder_id'])
            ->keyBy('rfi_id');
        $signed = $this->signatures->imagesFor(array_values(array_map('strval', array_filter([...$rfis->pluck('submitter_id')->all(), ...$answers->pluck('responder_id')->all()]))));
        $items = [];
        $sequence = 0;
        foreach ($rfis as $rfi) {
            $answer = $answers->get($rfi->id);
            $items[] = [
                'id' => $rfi->id, 'rfiNumber' => ++$sequence, 'subject' => $rfi->subject, 'question' => $rfi->question,
                'state' => $rfi->state, 'submittedAt' => $this->iso($rfi->submitted_at), 'submittedBy' => (string) ($rfi->submitted_by ?? ''), 'submittedBySignature' => $signed[(string) $rfi->submitter_id] ?? null,
                'answer' => $answer === null ? null : [
                    'text' => $answer->answer, 'requiresReinspection' => (bool) $answer->requires_reinspection,
                    'issuedAt' => $this->iso($answer->issued_at), 'respondedBy' => (string) ($answer->responded_by ?? ''),
                    'respondedBySignature' => $signed[(string) $answer->responder_id] ?? null,
                ],
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    /**
     * Every issued meeting minutes on the contract with names instead of account ids, for the printed minutes
     * (owner request 2026-12-09, spec 340). Same readers as the site forms.
     *
     * @return array{status:string,items?:list<array<string,mixed>>}
     */
    public function meetingMinutes(User $user, string $contractId): array
    {
        $contract = $this->forms->readableContract($user, $contractId);
        if ($contract === null) {
            return ['status' => 'inaccessible'];
        }
        $rows = DB::table('site_meeting_minutes')->where('contract_id', $contract->id)
            ->orderBy('meeting_date')->orderBy('issued_at')->orderBy('id')->limit(self::LIMIT)
            ->get(['id', 'meeting_type', 'meeting_date', 'attendee_account_ids', 'agenda', 'decisions', 'issued_by_customer_account_id', 'issued_by_company_id', 'issued_at', 'supersedes_minutes_id']);
        $actions = DB::table('site_meeting_actions as action')
            ->leftJoin('site_meeting_action_completions as done', 'done.action_id', '=', 'action.id')
            ->whereIn('action.meeting_minutes_id', $rows->pluck('id')->all())
            ->orderBy('action.due_date')->orderBy('action.id')
            ->get(['action.meeting_minutes_id', 'action.title', 'action.owner_customer_account_id', 'action.due_date', 'done.completed_at'])
            ->groupBy('meeting_minutes_id');
        $attendees = [];
        foreach ($rows as $row) {
            $attendees[$row->id] = array_values(array_filter((array) json_decode((string) $row->attendee_account_ids, true), 'is_string'));
        }
        $ids = array_merge(
            array_merge([], ...array_values($attendees)),
            $rows->pluck('issued_by_customer_account_id')->map(fn ($id): string => (string) $id)->all(),
            $actions->flatten(1)->pluck('owner_customer_account_id')->map(fn ($id): string => (string) $id)->all(),
        );
        $names = $this->names(array_values(array_unique($ids)));
        $signed = $this->signatures->imagesFor($rows->pluck('issued_by_customer_account_id')->map(fn ($id): string => (string) $id)->all());
        $items = [];
        $number = 0;
        foreach ($rows as $row) {
            $issuer = (string) $row->issued_by_customer_account_id;
            $items[] = [
                'id' => (string) $row->id, 'number' => ++$number, 'meetingType' => (string) $row->meeting_type,
                'meetingDate' => (string) $row->meeting_date, 'agenda' => (string) $row->agenda,
                'decisions' => array_values(array_filter((array) json_decode((string) $row->decisions, true), 'is_string')),
                'attendees' => array_map(fn (string $id): string => $names[$id] ?? '', $attendees[$row->id]),
                'actions' => ($actions[$row->id] ?? collect())->map(fn (object $action): array => [
                    'title' => (string) $action->title, 'owner' => $names[(string) $action->owner_customer_account_id] ?? '',
                    'dueDate' => (string) $action->due_date, 'completedAt' => $this->iso($action->completed_at),
                ])->values()->all(),
                'issuedBy' => [
                    'name' => $names[$issuer] ?? '',
                    'company' => (string) (DB::table('companies')->where('id', $row->issued_by_company_id)->value('label') ?? ''),
                    'signature' => $signed[$issuer] ?? null,
                ],
                'issuedAt' => $this->iso($row->issued_at),
                'supersedes' => $row->supersedes_minutes_id !== null,
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    /**
     * @param  list<mixed>  $ids
     * @return array<string,string>
     */
    private function names(array $ids): array
    {
        return $ids === [] ? [] : DB::table('customer_accounts')->whereIn('id', $ids)->pluck('label', 'id')->map(fn ($label): string => (string) $label)->all();
    }

    private function iso(mixed $value): ?string
    {
        return $value === null ? null : Carbon::parse((string) $value)->toISOString();
    }
}
