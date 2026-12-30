<?php

namespace App\Modules\CompanyLoans;

use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/** The append-only history of loans. Details are months, dates and amounts; a reason is written encrypted. */
final readonly class LoanHistory
{
    /**
     * @param  array{accountId:string,companyId:string}  $viewer
     * @param  array<string,mixed>|null  $details
     */
    public function record(array $viewer, string $action, ?string $loanId, ?array $details = null, ?string $reason = null): void
    {
        DB::table('company_loan_history')->insert([
            'company_id' => $viewer['companyId'], 'loan_id' => $loanId, 'action' => $action,
            'details' => $details === null ? null : json_encode($details, JSON_THROW_ON_ERROR), 'reason_encrypted' => $reason === null ? null : Crypt::encryptString($reason),
            'actor_account_id' => $viewer['accountId'], 'occurred_at' => now()->format('Y-m-d H:i:s.u'),
        ]);
    }

    /** @return list<array{id:string,action:string,by:?string,at:string,details:array<string,mixed>|null,reason:?string}> */
    public function of(string $loanId): array
    {
        return DB::table('company_loan_history as history')->leftJoin('customer_accounts as actor', 'actor.id', '=', 'history.actor_account_id')
            ->where('history.loan_id', $loanId)->orderBy('history.id')->limit(500)
            ->get(['history.id', 'history.action', 'history.details', 'history.reason_encrypted', 'history.occurred_at', 'actor.label as actor'])
            ->map(static fn (object $line): array => [
                'id' => (string) $line->id, 'action' => (string) $line->action, 'by' => $line->actor, 'at' => substr((string) $line->occurred_at, 0, 19),
                'details' => $line->details === null ? null : json_decode($line->details, true, 8, JSON_THROW_ON_ERROR),
                'reason' => $line->reason_encrypted === null ? null : Crypt::decryptString($line->reason_encrypted),
            ])->values()->all();
    }
}
