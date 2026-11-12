<?php

namespace Tests\Unit\ControlledEvidence;

use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PreparePrivateEvidenceDelivery;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceDelivery;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\StoredEvidenceObjectVersion;
use Illuminate\Http\UploadedFile;
use PHPUnit\Framework\TestCase;

final class PrivateEvidenceDeliveryCompletionTest extends TestCase
{
    public function test_failed_stream_is_not_a_zero_byte_completed_delivery(): void
    {
        [$repository, $service, $delivery] = $this->harness();

        $service->recordCompleted($delivery, false, false);

        self::assertSame([], $repository->completedByteCounts);
        $this->close($delivery);
    }

    public function test_partial_stream_is_not_a_completed_delivery(): void
    {
        [$repository, $service, $delivery] = $this->harness();

        $service->recordCompleted($delivery, 9, false);

        self::assertSame([], $repository->completedByteCounts);
        $this->close($delivery);
    }

    public function test_aborted_connection_is_not_a_completed_delivery(): void
    {
        [$repository, $service, $delivery] = $this->harness();

        $service->recordCompleted($delivery, 10, true);

        self::assertSame([], $repository->completedByteCounts);
        $this->close($delivery);
    }

    public function test_exact_complete_stream_is_recorded(): void
    {
        [$repository, $service, $delivery] = $this->harness();

        $service->recordCompleted($delivery, 10, false);

        self::assertSame([10], $repository->completedByteCounts);
        $this->close($delivery);
    }

    /** @return array{0: RecordingPrivateEvidenceDeliveryRepository, 1: PreparePrivateEvidenceDelivery, 2: PrivateEvidenceDelivery} */
    private function harness(): array
    {
        $repository = new RecordingPrivateEvidenceDeliveryRepository;
        $objects = new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('Not used by this test.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return false;
            }

            public function discardUncommitted(string $objectVersionId): void {}
        };
        $service = new PreparePrivateEvidenceDelivery($repository, $objects);
        $delivery = new PrivateEvidenceDelivery(
            '8f000000-0000-4000-8000-000000000012', '8f000000-0000-4000-8000-000000000013',
            'synthetic.pdf', 'application/pdf', fopen('php://memory', 'r'), 10, [
                'project_id' => '8f000000-0000-4000-8000-000000000002',
                'tender_package_id' => '8f000000-0000-4000-8000-000000000020',
                'package_business_version' => 1, 'actor_user_id' => 100,
                'actor_customer_account_id' => '8f000000-0000-4000-8000-000000000003',
                'company_id' => '8f000000-0000-4000-8000-000000000001',
            ],
        );

        return [$repository, $service, $delivery];
    }

    private function close(PrivateEvidenceDelivery $delivery): void
    {
        if (is_resource($delivery->stream)) {
            fclose($delivery->stream);
        }
    }
}

final class RecordingPrivateEvidenceDeliveryRepository implements PrivateEvidenceDeliveryRepository
{
    /** @var list<int> */
    public array $completedByteCounts = [];

    public function findOriginal(string $fileVersionId, string $projectId): ?array
    {
        return null;
    }

    public function recordStarted(string $deliveryId, string $fileVersionId, array $context): void {}

    public function recordCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void
    {
        $this->completedByteCounts[] = $bytesSent;
    }
}
