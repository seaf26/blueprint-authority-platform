<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Services\SiteInspectionCoordinationInstructionProjection;
use PHPUnit\Framework\TestCase;

final class SiteInspectionCoordinationInstructionProjectionTest extends TestCase
{
    public function test_it_returns_only_the_exact_request_contract_and_company_instruction(): void
    {
        $projection = new SiteInspectionCoordinationInstructionProjection();
        $decision = $this->decision(
            'sequence',
            [
                $this->ref('inspection-a', 'contract-a', 'company-a'),
                $this->ref('inspection-b', 'contract-b', 'company-b'),
            ],
            ['company-a' => 'Use the east access lane.', 'company-b' => 'Wait until the lane is clear.'],
        );

        self::assertSame([[
            'decisionType' => 'sequence',
            'instruction' => 'Use the east access lane.',
            'sequencePosition' => 1,
            'recordedAt' => '2026-11-10T08:00:00.000000Z',
        ]], $projection->forRequest([$decision], 'inspection-a', 'contract-a', 'company-a'));
        self::assertSame([[
            'decisionType' => 'sequence',
            'instruction' => 'Wait until the lane is clear.',
            'sequencePosition' => 2,
            'recordedAt' => '2026-11-10T08:00:00.000000Z',
        ]], $projection->forRequest([$decision], 'inspection-b', 'contract-b', 'company-b'));
    }

    public function test_it_omits_other_company_text_when_any_source_scope_does_not_match(): void
    {
        $projection = new SiteInspectionCoordinationInstructionProjection();
        $decision = $this->decision(
            'joint-inspection',
            [$this->ref('inspection-a', 'contract-a', 'company-a'), $this->ref('inspection-b', 'contract-b', 'company-b')],
            ['company-a' => 'Company A private instruction.', 'company-b' => 'Company B private instruction.'],
        );

        self::assertSame([], $projection->forRequest([$decision], 'inspection-a', 'contract-a', 'company-b'));
        self::assertSame([], $projection->forRequest([$decision], 'inspection-a', 'contract-b', 'company-a'));
        self::assertSame([], $projection->forRequest([$decision], 'unknown-inspection', 'contract-a', 'company-a'));
    }

    public function test_it_ignores_malformed_or_unrecognized_decisions(): void
    {
        $projection = new SiteInspectionCoordinationInstructionProjection();
        $malformed = (object) [
            'decision_type' => 'sequence',
            'inspection_refs' => '{bad json',
            'contractor_instructions' => '{bad json',
            'recorded_at' => '2026-11-10T08:00:00.000000Z',
        ];
        $unknown = $this->decision(
            'arbitrary-value',
            [$this->ref('inspection-a', 'contract-a', 'company-a')],
            ['company-a' => 'Instruction.'],
        );

        self::assertSame([], $projection->forRequest([$malformed, $unknown], 'inspection-a', 'contract-a', 'company-a'));
    }

    private function decision(string $type, array $refs, array $instructions): object
    {
        return (object) [
            'decision_type' => $type,
            'inspection_refs' => json_encode($refs, JSON_THROW_ON_ERROR),
            'contractor_instructions' => json_encode($instructions, JSON_THROW_ON_ERROR),
            'recorded_at' => '2026-11-10T08:00:00.000000Z',
        ];
    }

    private function ref(string $inspectionId, string $contractId, string $companyId): array
    {
        return [
            'inspectionRef' => ['recordType' => 'inspection-request', 'recordId' => $inspectionId, 'businessVersion' => 1],
            'contractId' => $contractId,
            'contractorCompanyId' => $companyId,
        ];
    }
}
