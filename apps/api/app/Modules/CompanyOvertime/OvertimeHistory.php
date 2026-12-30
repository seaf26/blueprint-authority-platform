<?php

namespace App\Modules\CompanyOvertime;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/** The append-only history of overtime. Details are dates, times and numbers; a reason is written encrypted. */
final readonly class OvertimeHistory
{
    /**
     * @param  array{accountId:string,companyId:string}  $viewer
     * @param  array{requestId?:string,personId?:string,month?:string}  $about
     * @param  array<string,mixed>|null  $details
     */
    public function record(array $viewer, string $action, array $about, ?array $details = null, ?string $reason = null): void
    {
        DB::table('company_overtime_history')->insert([
            'company_id' => $viewer['companyId'], 'request_id' => $about['requestId'] ?? null, 'person_id' => $about['personId'] ?? null, 'month' => $about['month'] ?? null,
            'action' => $action, 'details' => $details === null ? null : json_encode($details, JSON_THROW_ON_ERROR),
            'reason_encrypted' => $reason === null ? null : Crypt::encryptString($reason),
            'actor_account_id' => $viewer['accountId'], 'occurred_at' => now()->format('Y-m-d H:i:s.u'),
        ]);
    }

    /** @return list<array<string,mixed>> */
    public function ofRequest(string $requestId): array
    {
        return $this->lines(DB::table('company_overtime_history as history')->where('history.request_id', $requestId));
    }

    /** @return list<array<string,mixed>> */
    public function ofMonth(string $personId, string $month): array
    {
        return $this->lines(DB::table('company_overtime_history as history')->where('history.person_id', $personId)->where('history.month', $month));
    }

    /** @return list<array{id:string,action:string,by:?string,at:string,details:array<string,mixed>|null,reason:?string}> */
    private function lines(Builder $query): array
    {
        return $query->leftJoin('customer_accounts as actor', 'actor.id', '=', 'history.actor_account_id')->orderBy('history.id')->limit(200)
            ->get(['history.id', 'history.action', 'history.details', 'history.reason_encrypted', 'history.occurred_at', 'actor.label as actor'])
            ->map(static fn (object $line): array => [
                'id' => (string) $line->id, 'action' => (string) $line->action, 'by' => $line->actor, 'at' => substr((string) $line->occurred_at, 0, 19),
                'details' => $line->details === null ? null : json_decode($line->details, true, 8, JSON_THROW_ON_ERROR),
                'reason' => $line->reason_encrypted === null ? null : Crypt::decryptString($line->reason_encrypted),
            ])->values()->all();
    }
}
