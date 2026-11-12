<?php

namespace Tests\Unit\Projects;

use App\Modules\Projects\DTOs\ProjectDocumentContentDelivery;
use App\Modules\Projects\Repositories\Contracts\ProjectDocumentContentDeliveryRepository;
use App\Modules\Projects\Services\CompleteProjectDocumentContentDelivery;
use PHPUnit\Framework\TestCase;

final class CompleteProjectDocumentContentDeliveryTest extends TestCase
{
    public function test_failed_or_short_stream_is_not_recorded_as_complete(): void
    {
        $repository = new class implements ProjectDocumentContentDeliveryRepository
        {
            /** @var list<int> */
            public array $completedByteCounts = [];

            public function recordStarted(string $deliveryId, string $fileVersionId, array $context): void {}

            public function recordCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void
            {
                $this->completedByteCounts[] = $bytesSent;
            }
        };
        $completion = new CompleteProjectDocumentContentDelivery($repository);
        $delivery = $this->delivery(22);

        $completion->execute($delivery, false, false);
        $completion->execute($delivery, 21, false);
        $completion->execute($delivery, 22, true);

        self::assertSame([], $repository->completedByteCounts);
        fclose($delivery->stream);
    }

    public function test_stream_is_recorded_complete_only_when_the_full_expected_byte_count_is_sent(): void
    {
        $repository = new class implements ProjectDocumentContentDeliveryRepository
        {
            /** @var list<int> */
            public array $completedByteCounts = [];

            public function recordStarted(string $deliveryId, string $fileVersionId, array $context): void {}

            public function recordCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void
            {
                $this->completedByteCounts[] = $bytesSent;
            }
        };
        $completion = new CompleteProjectDocumentContentDelivery($repository);
        $delivery = $this->delivery(22);

        $completion->execute($delivery, 22, false);

        self::assertSame([22], $repository->completedByteCounts);
        fclose($delivery->stream);
    }

    private function delivery(int $expectedBytes): ProjectDocumentContentDelivery
    {
        $context = [
            'project_id' => '8f000000-0000-4000-8000-000000000002',
            'document_id' => '8f000000-0000-4000-8000-000000000004',
            'document_business_version' => 1, 'actor_user_id' => 100,
            'actor_customer_account_id' => '8f000000-0000-4000-8000-000000000003',
            'company_id' => '8f000000-0000-4000-8000-000000000001',
        ];

        return new ProjectDocumentContentDelivery(
            '8f000000-0000-4000-8000-000000000012', '8f000000-0000-4000-8000-000000000013',
            'synthetic.pdf', fopen('php://memory', 'r'), $expectedBytes, $context,
        );
    }
}
