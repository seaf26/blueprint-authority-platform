<?php

namespace App\Modules\Design\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * When the Owner first recorded receipt of each drawing revision: the earliest recorded receipt of a sent transmittal
 * that carried it. Review time runs from this moment to the CEO's decision (dashboard numbers and review-time report).
 */
final readonly class DesignRevisionReceipts
{
    /** @return array<string,CarbonImmutable> revision id => first receipt */
    public function firstReceivedAt(string $projectId): array
    {
        $received = [];
        $transmittals = DB::table('design_transmittals as transmittals')
            ->join('design_transmittal_receipts as receipts', 'receipts.transmittal_id', '=', 'transmittals.id')
            ->where('transmittals.project_id', $projectId)
            ->where('transmittals.status', 'sent')
            ->get(['transmittals.included_revision_snapshot', 'receipts.received_at']);
        foreach ($transmittals as $row) {
            $snapshot = json_decode((string) $row->included_revision_snapshot, true);
            if (! is_array($snapshot)) {
                continue;
            }
            $at = CarbonImmutable::parse((string) $row->received_at);
            foreach ($snapshot as $entry) {
                $revisionId = is_array($entry) ? ($entry['revision_id'] ?? null) : null;
                if (is_string($revisionId) && (! isset($received[$revisionId]) || $at->lt($received[$revisionId]))) {
                    $received[$revisionId] = $at;
                }
            }
        }

        return $received;
    }

    /** Whole and part days between receipt and decision, never negative, to three decimals. */
    public static function days(CarbonImmutable $receivedAt, CarbonImmutable $decidedAt): float
    {
        return round(max(0, $decidedAt->getTimestamp() - $receivedAt->getTimestamp()) / 86400, 3);
    }
}
