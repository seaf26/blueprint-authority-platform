<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * The contractual payment due date of a claim (owner decision 2026-12-01): the Resident Engineer certification date plus
 * the contract payment period. Readable by whoever may read the claim's payment position, which does the authorisation.
 */
final readonly class ReadIpcPaymentDueDate
{
    public function __construct(private ReadIpcPaymentPosition $position) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $ipcVersionId): array
    {
        $result = $this->position->execute($user, $contractId, $ipcVersionId);
        if ($result['status'] !== 'ready') {
            return ['status' => $result['status']];
        }
        $days = DB::table('contracts')->where('id', $contractId)->value('payment_period_days');
        $periodDays = $days === null ? null : (int) $days;
        $origin = $result['data']['dueClockOrigin'] ?? null;

        return ['status' => 'ready', 'data' => [
            'claim_id' => $ipcVersionId,
            'payment_period_days' => $periodDays,
            'payment_due_date' => IpcMoneyPreview::dueDate(is_string($origin) ? $origin : null, $periodDays),
        ]];
    }
}
