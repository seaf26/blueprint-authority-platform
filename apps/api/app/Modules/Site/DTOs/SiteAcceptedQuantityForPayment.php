<?php

namespace App\Modules\Site\DTOs;

/** Immutable payable Site source facts; the Payments module receives references, never Site write access. */
final readonly class SiteAcceptedQuantityForPayment
{
    /** @param array<string, mixed>|null $condition
     * @param  list<array<string, mixed>>  $evidenceRefs
     */
    public function __construct(
        public string $id,
        public int $businessVersion,
        public string $projectId,
        public string $contractId,
        public int $contractBusinessVersion,
        public string $inspectionRequestId,
        public int $inspectionBusinessVersion,
        public string $gradeDecisionId,
        public int $gradeDecisionBusinessVersion,
        public string $grade,
        public string $contractWorkItemId,
        public string $acceptedQuantity,
        public string $unit,
        public ?array $condition,
        public array $evidenceRefs,
    ) {}
}
