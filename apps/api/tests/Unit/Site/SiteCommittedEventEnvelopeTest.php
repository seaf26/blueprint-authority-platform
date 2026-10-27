<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Events\SiteCommittedEventEnvelope;
use PHPUnit\Framework\TestCase;

final class SiteCommittedEventEnvelopeTest extends TestCase
{
    public function test_it_applies_the_pinned_site_producer_without_losing_submission_evidence_fields(): void
    {
        $event = SiteCommittedEventEnvelope::from([
            'eventId' => 'event-1',
            'source' => ['recordType' => 'inspection-request', 'recordId' => 'inspection-1', 'businessVersion' => 1],
            'scope' => ['projectId' => 'project-1', 'contractId' => 'contract-1'],
            'occurredAt' => '2026-10-27T12:00:00.000000Z',
            'recordedAt' => '2026-10-27T12:00:00.000000Z',
            'attribution' => ['actorId' => 'actor-1', 'organisationId' => 'company-1', 'roleReference' => 'contractor-site-engineer'],
            'correlationId' => 'correlation-1',
            'causationId' => 'command-1',
            'payload' => [
                'transition' => 'site.ir.submit',
                'result' => ['recordType' => 'inspection-request', 'recordId' => 'inspection-1', 'businessVersion' => 1],
                'evidenceRefs' => [['fileVersionId' => 'file-1']],
            ],
        ]);

        self::assertSame('workflow.transition.committed', $event['eventType']);
        self::assertSame(2, $event['schemaVersion']);
        self::assertSame(['name' => 'site-contract', 'version' => '1.0.0'], $event['producer']);
        self::assertSame([
            'kind' => 'workflow-transition',
            'transition' => 'site.ir.submit',
            'result' => ['recordType' => 'inspection-request', 'recordId' => 'inspection-1', 'businessVersion' => 1],
            'evidenceRefs' => [['fileVersionId' => 'file-1']],
        ], $event['payload']);
    }
}
