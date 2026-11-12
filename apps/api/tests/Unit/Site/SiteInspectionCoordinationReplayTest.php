<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Services\SiteInspectionCoordinationReplay;
use PHPUnit\Framework\TestCase;

final class SiteInspectionCoordinationReplayTest extends TestCase
{
    public function test_pair_must_still_be_present_at_the_exact_source_versions(): void
    {
        $pair = [
            ['inspectionRef' => ['recordType' => 'inspection-request', 'recordId' => 'ir-a', 'businessVersion' => 2], 'contractId' => 'contract-a'],
            ['inspectionRef' => ['recordType' => 'inspection-request', 'recordId' => 'ir-b', 'businessVersion' => 4], 'contractId' => 'contract-b'],
        ];

        self::assertSame($pair, SiteInspectionCoordinationReplay::matchingPair([
            ['recordId' => 'ir-b', 'businessVersion' => 4],
            ['recordId' => 'ir-a', 'businessVersion' => 2],
        ], [['inspections' => $pair]]));
        self::assertNull(SiteInspectionCoordinationReplay::matchingPair([
            ['recordId' => 'ir-b', 'businessVersion' => 3],
            ['recordId' => 'ir-a', 'businessVersion' => 2],
        ], [['inspections' => $pair]]));
        self::assertNull(SiteInspectionCoordinationReplay::matchingPair([
            ['recordId' => 'ir-a', 'businessVersion' => 2],
            ['recordId' => 'ir-a', 'businessVersion' => 2],
        ], [['inspections' => $pair]]));
        self::assertSame([$pair[1], $pair[0]], SiteInspectionCoordinationReplay::orderedPair([
            ['recordId' => 'ir-b', 'businessVersion' => 4],
            ['recordId' => 'ir-a', 'businessVersion' => 2],
        ], $pair));
    }

    public function test_receipt_must_match_the_exact_decision_and_current_source_pair(): void
    {
        $input = [
            'decision_type' => 'sequence',
            'reason' => ' Confirm access sequence ',
            'contractor_instructions' => ['company-b' => 'Wait for signal', 'company-a' => 'Proceed first'],
        ];
        $refs = [
            ['inspectionRef' => ['recordType' => 'inspection-request', 'recordId' => 'ir-a', 'businessVersion' => 2], 'contractId' => 'contract-a'],
            ['inspectionRef' => ['recordType' => 'inspection-request', 'recordId' => 'ir-b', 'businessVersion' => 4], 'contractId' => 'contract-b'],
        ];
        $row = (object) [
            'project_id' => 'project-a',
            'coordinator_customer_account_id' => 'account-re',
            'coordinator_company_id' => 'company-re',
            'decision_type' => 'sequence',
            'reason' => 'Confirm access sequence',
            'business_version' => 1,
            'command_fingerprint' => 'fingerprint',
            'inspection_refs' => json_encode($refs, JSON_THROW_ON_ERROR),
            'contractor_instructions' => json_encode(['company-a' => 'Proceed first', 'company-b' => 'Wait for signal'], JSON_THROW_ON_ERROR),
        ];

        self::assertTrue(SiteInspectionCoordinationReplay::matchesDecision(
            $row, 'project-a', 'account-re', 'company-re', $input, $refs, 'fingerprint',
        ));

        $row->inspection_refs = json_encode([$refs[0], [...$refs[1], 'state' => 'accepted']], JSON_THROW_ON_ERROR);
        self::assertFalse(SiteInspectionCoordinationReplay::matchesDecision(
            $row, 'project-a', 'account-re', 'company-re', $input, $refs, 'fingerprint',
        ));
    }
}
