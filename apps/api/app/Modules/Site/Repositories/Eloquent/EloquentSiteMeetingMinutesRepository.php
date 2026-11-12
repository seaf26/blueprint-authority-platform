<?php

namespace App\Modules\Site\Repositories\Eloquent;

use App\Modules\Site\Repositories\Contracts\SiteMeetingMinutesRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class EloquentSiteMeetingMinutesRepository implements SiteMeetingMinutesRepository
{
    public function minutes(string $minutesId): ?object
    {
        $row = DB::table('site_meeting_minutes')->where('id', $minutesId)->first();

        return $row === null ? null : $this->decodeMinutes($row);
    }

    public function summariesForContract(string $contractId): array
    {
        return DB::table('site_meeting_minutes')
            ->where('contract_id', $contractId)
            ->orderByDesc('meeting_date')
            ->orderByDesc('issued_at')
            ->orderBy('id')
            ->get([
                'id', 'contract_id', 'contract_business_version', 'meeting_type', 'meeting_date', 'issued_at',
                'supersedes_minutes_id', 'supersedes_business_version', 'business_version',
            ])->all();
    }

    public function openActionSummariesForContract(string $contractId, int $contractBusinessVersion): array
    {
        return DB::table('site_meeting_actions as action')
            ->join('site_meeting_minutes as minutes', 'minutes.id', '=', 'action.meeting_minutes_id')
            ->leftJoin('site_meeting_action_completions as completion', 'completion.action_id', '=', 'action.id')
            ->where('minutes.contract_id', $contractId)
            ->where('minutes.contract_business_version', $contractBusinessVersion)
            ->whereNull('completion.action_id')
            ->orderBy('action.due_date')
            ->orderBy('action.id')
            ->get([
                'minutes.id as meeting_minutes_id', 'action.id', 'action.business_version', 'action.title',
                'action.owner_customer_account_id', 'action.due_date',
            ])
            ->all();
    }

    public function minutesForUpdate(string $minutesId): ?object
    {
        $row = DB::table('site_meeting_minutes')->where('id', $minutesId)->lockForUpdate()->first();

        return $row === null ? null : $this->decodeMinutes($row);
    }

    public function actionForUpdate(string $actionId): ?object
    {
        return DB::table('site_meeting_actions as action')
            ->leftJoin('site_meeting_action_completions as completion', 'completion.action_id', '=', 'action.id')
            ->where('action.id', $actionId)->lockForUpdate()
            ->first([
                'action.*', 'completion.completion_evidence_file_version_ids', 'completion.completed_by_customer_account_id',
                'completion.completed_by_company_id', 'completion.completed_at',
            ]);
    }

    public function action(string $actionId): ?object
    {
        $row = DB::table('site_meeting_actions as action')
            ->leftJoin('site_meeting_action_completions as completion', 'completion.action_id', '=', 'action.id')
            ->where('action.id', $actionId)
            ->first([
                'action.*', 'completion.completion_evidence_file_version_ids', 'completion.completed_at',
            ]);

        return $row === null ? null : $this->decodeAction($row);
    }

    public function commandForUpdate(string $commandId): ?object
    {
        return DB::table('site_meeting_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function actionsForMinutes(string $minutesId): array
    {
        return DB::table('site_meeting_actions as action')
            ->leftJoin('site_meeting_action_completions as completion', 'completion.action_id', '=', 'action.id')
            ->where('action.meeting_minutes_id', $minutesId)
            ->orderBy('action.due_date')->orderBy('action.id')
            ->get([
                'action.*', 'completion.completion_evidence_file_version_ids', 'completion.completed_at',
            ])->map(fn (object $row): object => $this->decodeAction($row))->all();
    }

    public function createMinutes(array $minutes): void
    {
        DB::table('site_meeting_minutes')->insert($minutes);
    }

    public function createAction(array $action): void
    {
        DB::table('site_meeting_actions')->insert($action);
    }

    public function createCompletion(array $completion): void
    {
        DB::table('site_meeting_action_completions')->insert($completion);
    }

    public function createCommand(array $command): void
    {
        DB::table('site_meeting_commands')->insert($command);
    }

    public function appendAudit(array $audit): void
    {
        DB::table('site_audits')->insert($audit);
    }

    public function appendOutboxMessage(array $message): void
    {
        DB::table('outbox_messages')->insert($message);
    }

    private function decodeMinutes(object $row): object
    {
        $row->attendee_account_ids = $this->decode($row->attendee_account_ids);
        $row->decisions = $this->decode($row->decisions);
        $row->issued_file_version_ids = $this->decode($row->issued_file_version_ids);
        $row->required_signature_account_ids = $this->decode($row->required_signature_account_ids);

        return $row;
    }

    private function decodeAction(object $row): object
    {
        $row->completion_evidence_file_version_ids = $row->completion_evidence_file_version_ids === null
            ? [] : $this->decode($row->completion_evidence_file_version_ids);
        $row->state = $row->completed_at === null ? 'open' : 'completed';
        $row->completed_at = $row->completed_at === null ? null : Carbon::parse($row->completed_at)->toISOString();

        return $row;
    }

    /** @return list<mixed> */
    private function decode(mixed $value): array
    {
        $decoded = is_string($value) ? json_decode($value, true, 512, JSON_THROW_ON_ERROR) : $value;

        return is_array($decoded) ? array_values($decoded) : [];
    }
}
