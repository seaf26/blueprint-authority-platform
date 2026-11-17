<?php

namespace App\Modules\Site\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Projects the current four-hour Consultant response window without changing the inspection clock. */
final readonly class SiteInspectionResponseWindow
{
    /** @return array{startsAt:Carbon,endsAt:Carbon,accountId:?string,breached:bool} */
    public function forInspection(object $inspection, Carbon $adjustedDueAt): array
    {
        $breach = DB::table('site_consultant_sla_breaches')
            ->where('inspection_request_id', $inspection->id)
            ->first();
        if ($breach !== null) {
            $endsAt = Carbon::parse($breach->escalation_due_at);

            return [
                'startsAt' => $endsAt->copy()->subHours(4),
                'endsAt' => $endsAt,
                'accountId' => $breach->responsible_customer_account_id === null ? null : (string) $breach->responsible_customer_account_id,
                'breached' => true,
            ];
        }

        if ($inspection->state !== 'claimed') {
            $startsAt = $adjustedDueAt->copy();

            return ['startsAt' => $startsAt, 'endsAt' => $startsAt->copy()->addHours(4), 'accountId' => null, 'breached' => false];
        }

        $claim = DB::table('site_inspection_claims')->where('inspection_request_id', $inspection->id)->first();
        if ($claim === null) {
            $startsAt = $adjustedDueAt->copy();

            return ['startsAt' => $startsAt, 'endsAt' => $startsAt->copy()->addHours(4), 'accountId' => null, 'breached' => false];
        }

        $reassignment = DB::table('site_inspection_reassignments')
            ->where('inspection_request_id', $inspection->id)
            ->where('result_record_version', $inspection->record_version)
            ->where('to_customer_account_id', $claim->customer_account_id)
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->first();
        $assignmentAt = Carbon::parse($reassignment->occurred_at ?? $claim->claimed_at);
        $startsAt = $assignmentAt->greaterThan($adjustedDueAt) ? $assignmentAt : $adjustedDueAt->copy();

        return [
            'startsAt' => $startsAt,
            'endsAt' => $startsAt->copy()->addHours(4),
            'accountId' => (string) $claim->customer_account_id,
            'breached' => false,
        ];
    }
}
