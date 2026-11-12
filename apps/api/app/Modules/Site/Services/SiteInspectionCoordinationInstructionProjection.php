<?php

namespace App\Modules\Site\Services;

/** Projects only the addressed company's instruction onto its own submitted request. */
final class SiteInspectionCoordinationInstructionProjection
{
    /**
     * @param  list<object>  $decisions
     * @return list<array{decisionType:string,instruction:string,sequencePosition:?int,recordedAt:string}>
     */
    public function forRequest(array $decisions, string $inspectionId, string $contractId, string $companyId): array
    {
        $result = [];
        foreach ($decisions as $decision) {
            $refs = json_decode((string) ($decision->inspection_refs ?? ''), true);
            $instructions = json_decode((string) ($decision->contractor_instructions ?? ''), true);
            $decisionType = $decision->decision_type ?? null;
            $instruction = is_array($instructions) ? ($instructions[$companyId] ?? null) : null;
            if (! is_array($refs) || ! array_is_list($refs) || count($refs) !== 2
                || ! is_array($instructions) || count($instructions) !== 2
                || ! is_string($instruction) || trim($instruction) === ''
                || ! in_array($decisionType, ['sequence', 'joint-inspection', 'release-condition'], true)) {
                continue;
            }

            foreach ($refs as $order => $ref) {
                $inspectionRef = is_array($ref) ? ($ref['inspectionRef'] ?? null) : null;
                if (! is_array($inspectionRef)
                    || ($inspectionRef['recordType'] ?? null) !== 'inspection-request'
                    || ($inspectionRef['recordId'] ?? null) !== $inspectionId
                    || ($ref['contractId'] ?? null) !== $contractId
                    || ($ref['contractorCompanyId'] ?? null) !== $companyId) {
                    continue;
                }

                $recordedAt = $decision->recorded_at ?? null;
                if (! is_string($recordedAt) || $recordedAt === '') {
                    break;
                }
                $result[] = [
                    'decisionType' => $decisionType,
                    'instruction' => $instruction,
                    'sequencePosition' => $decisionType === 'sequence' ? $order + 1 : null,
                    'recordedAt' => $recordedAt,
                ];
                break;
            }
        }

        return $result;
    }
}
