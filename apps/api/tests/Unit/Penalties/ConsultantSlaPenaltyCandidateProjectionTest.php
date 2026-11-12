<?php

namespace Tests\Unit\Penalties;

use App\Modules\Penalties\DTOs\PenaltyRulesProvenanceResolution;
use App\Modules\Penalties\DTOs\PenaltyRulesVersionProvenance;
use App\Modules\Penalties\Services\ConsultantSlaPenaltyCandidateProjection;
use PHPUnit\Framework\TestCase;

final class ConsultantSlaPenaltyCandidateProjectionTest extends TestCase
{
    public function test_it_projects_a_breach_as_awaiting_rules_without_creating_financial_state(): void
    {
        $candidate = ConsultantSlaPenaltyCandidateProjection::fromBreach($this->breach(), PenaltyRulesProvenanceResolution::unavailable(), 4);

        self::assertSame('consultant-sla-breach', $candidate['source_ref']['recordType']);
        self::assertSame('breach-1', $candidate['source_ref']['recordId']);
        self::assertSame('inspection-1', $candidate['inspection_ref']['recordId']);
        self::assertSame('awaiting-rules-source', $candidate['status']);
        self::assertNull($candidate['penalty_rules_ref']);
        self::assertSame(4.0, $candidate['elapsed_hours_at_breach']);
        self::assertSame(0.0, $candidate['verified_outage_hours']);
        self::assertNull($candidate['response_grade']);
        self::assertNull($candidate['response_at']);
        self::assertNull($candidate['elapsed_hours_until_response']);
        self::assertSame([
            'source_ref', 'inspection_ref', 'inspection_number', 'recorded_at', 'original_due_at', 'adjusted_due_at',
            'escalation_due_at', 'elapsed_hours_at_breach', 'verified_outage_hours', 'response_grade', 'response_at',
            'elapsed_hours_until_response', 'status', 'penalty_rules_ref',
        ], array_keys($candidate));
    }

    public function test_it_reports_verified_outage_extension_and_actual_grade_response_time(): void
    {
        $breach = $this->breach();
        $breach['original_due_at'] = '2026-11-08T05:00:00Z';
        $breach['adjusted_due_at'] = '2026-11-08T07:00:00Z';
        $breach['recorded_at'] = '2026-11-08T11:00:00Z';
        foreach (['A', 'B', 'C', 'D'] as $grade) {
            $breach['grade_outcome'] = ['grade' => $grade, 'graded_at' => '2026-11-08T13:30:00Z'];

            $candidate = ConsultantSlaPenaltyCandidateProjection::fromBreach($breach, PenaltyRulesProvenanceResolution::unavailable(), 4);

            self::assertSame(4.0, $candidate['elapsed_hours_at_breach']);
            self::assertSame(2.0, $candidate['verified_outage_hours']);
            self::assertSame($grade, $candidate['response_grade']);
            self::assertSame('2026-11-08T13:30:00+00:00', $candidate['response_at']);
            self::assertSame(6.5, $candidate['elapsed_hours_until_response']);
        }
    }

    public function test_it_links_exact_rule_provenance_but_keeps_the_candidate_pending_review(): void
    {
        $mapping = new PenaltyRulesVersionProvenance(
            '50000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000003', 4,
            'penalty-rules', '53000000-0000-4000-8000-000000000002', 2,
            '54000000-0000-4000-8000-000000000002', '56000000-0000-4000-8000-000000000002',
            '57000000-0000-4000-8000-000000000002', str_repeat('a', 64), 'tender.package',
            '50000000-0000-4000-8000-000000000003', 4,
        );
        $candidate = ConsultantSlaPenaltyCandidateProjection::fromBreach(
            $this->breach(),
            PenaltyRulesProvenanceResolution::available($mapping),
            4,
        );

        self::assertSame('pending-review', $candidate['status']);
        self::assertSame([
            'recordType' => 'penalty-rules',
            'recordId' => '53000000-0000-4000-8000-000000000002',
            'businessVersion' => 2,
            'fileVersionId' => '54000000-0000-4000-8000-000000000002',
        ], $candidate['penalty_rules_ref']);
        self::assertArrayNotHasKey('amount', $candidate);
        self::assertArrayNotHasKey('formula', $candidate);
        self::assertArrayNotHasKey('currency', $candidate);
        self::assertArrayNotHasKey('payment_status', $candidate);
    }

    public function test_it_keeps_a_candidate_awaiting_rules_when_the_contract_pins_a_different_tender_version(): void
    {
        $mapping = new PenaltyRulesVersionProvenance(
            '50000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000003', 4,
            'penalty-rules', '53000000-0000-4000-8000-000000000002', 2,
            '54000000-0000-4000-8000-000000000002', '56000000-0000-4000-8000-000000000002',
            '57000000-0000-4000-8000-000000000002', str_repeat('a', 64), 'tender.package',
            '50000000-0000-4000-8000-000000000003', 4,
        );

        $candidate = ConsultantSlaPenaltyCandidateProjection::fromBreach(
            $this->breach(),
            PenaltyRulesProvenanceResolution::available($mapping),
            3,
        );

        self::assertSame('awaiting-rules-source', $candidate['status']);
        self::assertNull($candidate['penalty_rules_ref']);
    }

    /** @return array<string,mixed> */
    private function breach(): array
    {
        return [
            'breach_ref' => ['recordType' => 'consultant-sla-breach', 'recordId' => 'breach-1', 'businessVersion' => 1],
            'inspection_ref' => ['recordType' => 'inspection-request', 'recordId' => 'inspection-1', 'businessVersion' => 3],
            'inspection_number' => 28,
            'recorded_at' => '2026-11-08T10:00:00Z',
            'original_due_at' => '2026-11-08T06:00:00Z',
            'adjusted_due_at' => '2026-11-08T06:00:00Z',
            'escalation_due_at' => '2026-11-08T10:00:00Z',
        ];
    }
}
