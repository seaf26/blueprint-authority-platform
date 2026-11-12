<?php

namespace App\Modules\Penalties\Services;

use App\Modules\Penalties\DTOs\PenaltyRulesProvenanceResolution;
use Carbon\CarbonImmutable;

/** Read-only Penalties projection; it deliberately has no financial or decision state. */
final class ConsultantSlaPenaltyCandidateProjection
{
    /** @param array<string,mixed> $breach
     * @return array<string,mixed>
     */
    public static function fromBreach(array $breach, PenaltyRulesProvenanceResolution $rules, int $contractTenderBusinessVersion): array
    {
        $mapping = $rules->status === 'available' && $rules->mapping?->packageBusinessVersion === $contractTenderBusinessVersion
            ? $rules->mapping
            : null;
        $originalDueAt = CarbonImmutable::parse((string) $breach['original_due_at']);
        $adjustedDueAt = CarbonImmutable::parse((string) $breach['adjusted_due_at']);
        $recordedAt = CarbonImmutable::parse((string) $breach['recorded_at']);
        $gradedAt = is_array($breach['grade_outcome'] ?? null)
            ? CarbonImmutable::parse((string) $breach['grade_outcome']['graded_at'])
            : null;

        return [
            'source_ref' => $breach['breach_ref'],
            'inspection_ref' => $breach['inspection_ref'],
            'inspection_number' => $breach['inspection_number'],
            'recorded_at' => $breach['recorded_at'],
            'original_due_at' => $breach['original_due_at'],
            'adjusted_due_at' => $breach['adjusted_due_at'],
            'escalation_due_at' => $breach['escalation_due_at'],
            'elapsed_hours_at_breach' => round(max(0, $recordedAt->getTimestamp() - $adjustedDueAt->getTimestamp()) / 3600, 4),
            'verified_outage_hours' => round(max(0, $adjustedDueAt->getTimestamp() - $originalDueAt->getTimestamp()) / 3600, 4),
            'response_grade' => $gradedAt === null ? null : (string) $breach['grade_outcome']['grade'],
            'response_at' => $gradedAt === null ? null : (string) $breach['grade_outcome']['graded_at'],
            'elapsed_hours_until_response' => $gradedAt === null
                ? null
                : round(max(0, $gradedAt->getTimestamp() - $adjustedDueAt->getTimestamp()) / 3600, 4),
            'status' => $mapping === null ? 'awaiting-rules-source' : 'pending-review',
            'penalty_rules_ref' => $mapping === null ? null : [
                'recordType' => $mapping->rulesRecordType,
                'recordId' => $mapping->rulesRecordId,
                'businessVersion' => $mapping->rulesBusinessVersion,
                'fileVersionId' => $mapping->issuedFileVersionId,
            ],
        ];
    }
}
