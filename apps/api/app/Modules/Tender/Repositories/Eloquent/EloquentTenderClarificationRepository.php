<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\Tender\Repositories\Contracts\TenderClarificationRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentTenderClarificationRepository implements TenderClarificationRepository
{
    public function packageForRead(string $tenderId): ?array
    {
        $row = DB::table('tender_packages')->where('id', $tenderId)->first(['id', 'project_id', 'state']);

        return $row === null ? null : (array) $row;
    }

    public function listForTender(string $tenderId, ?string $requesterAccountId = null): array
    {
        $latestResponses = DB::table('tender_clarification_responses')
            ->selectRaw('clarification_id, MAX(response_version) as response_version')
            ->groupBy('clarification_id');
        $query = DB::table('tender_clarifications as clarification')
            ->leftJoinSub($latestResponses, 'latest_response', fn ($join) => $join->on('latest_response.clarification_id', '=', 'clarification.id'))
            ->leftJoin('tender_clarification_responses as response', function ($join): void {
                $join->on('response.clarification_id', '=', 'clarification.id')
                    ->on('response.response_version', '=', 'latest_response.response_version');
            })
            ->leftJoin('tender_addenda as issued_addendum', function ($join): void {
                $join->on('issued_addendum.tender_package_id', '=', 'clarification.tender_package_id')
                    ->on('issued_addendum.source_clarification_id', '=', 'clarification.id')
                    ->on('issued_addendum.source_response_id', '=', 'response.id')
                    ->on('issued_addendum.source_response_version', '=', 'response.response_version');
            })
            ->where('clarification.tender_package_id', $tenderId)
            ->orderByDesc('clarification.asked_at');
        if ($requesterAccountId !== null) {
            $query->where('clarification.requester_customer_account_id', $requesterAccountId);
        }

        return $query->get([
            'clarification.id', 'clarification.source_file_version_id', 'clarification.question_text', 'clarification.status',
            'clarification.business_version', 'clarification.record_version', 'clarification.asked_at',
            'response.response_version', 'response.disposition', 'response.answer_text', 'response.reason', 'response.answered_at',
            'issued_addendum.id as issued_addendum_id',
        ])->map(static function (object $row) use ($requesterAccountId): array {
            $responseVisible = $row->response_version !== null
                && ($requesterAccountId === null || $row->disposition !== 'scope_change_pending' || $row->issued_addendum_id !== null);

            return [
                'id' => $row->id, 'source_file_version_id' => $row->source_file_version_id, 'question_text' => $row->question_text,
                'status' => $row->status, 'business_version' => (int) $row->business_version, 'record_version' => (int) $row->record_version,
                'asked_at' => $row->asked_at, 'response' => ! $responseVisible ? null : [
                    'version' => (int) $row->response_version, 'status' => $row->disposition, 'answer_text' => $row->answer_text,
                    'reason' => $row->reason, 'answered_at' => $row->answered_at,
                ],
            ];
        })->all();
    }
}
