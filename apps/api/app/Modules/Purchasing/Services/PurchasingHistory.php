<?php

namespace App\Modules\Purchasing\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Purchasing's own private history (spec 364). Never the project activity log, which the owner company reads. */
final readonly class PurchasingHistory
{
    /** Call inside the transaction that holds the lock on the subject. @param array<string,mixed> $details */
    public function record(string $companyId, string $subjectType, string $subjectId, string $action, array $details, string $accountId): void
    {
        $sequence = (int) DB::table('purchasing_events')->where('subject_type', $subjectType)->where('subject_id', $subjectId)->max('sequence') + 1;
        DB::table('purchasing_events')->insert([
            'id' => (string) Str::uuid(), 'company_id' => $companyId, 'subject_type' => $subjectType, 'subject_id' => $subjectId,
            'sequence' => $sequence, 'action' => $action, 'details' => json_encode((object) $details, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            'by_customer_account_id' => $accountId, 'occurred_at' => now(),
        ]);
    }
}
