<?php

namespace Tests\Unit\Contracts;

use App\Modules\Contracts\DTOs\ContractHandoverAttachmentDelivery;
use App\Modules\Contracts\Repositories\Contracts\ContractReadRepository;
use App\Modules\Contracts\Repositories\Contracts\ContractSiteHandoverRepository;
use App\Modules\Contracts\Services\DownloadContractSiteHandoverAttachment;
use App\Modules\Contracts\Services\ReadScopedContract;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\IdentityAccess\Appointments\ConsultantAppointmentAccess;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Mockery;
use Mockery\Adapter\Phpunit\MockeryPHPUnitIntegration;
use PHPUnit\Framework\TestCase;

final class ContractHandoverAttachmentDeliveryCompletionTest extends TestCase
{
    use MockeryPHPUnitIntegration;

    public function test_only_complete_unaborted_stream_records_delivery_completion(): void
    {
        $access = new ScopedAccessPolicy(
            Mockery::mock(CustomerAccountRepository::class),
            Mockery::mock(ScopedAccessGrantRepository::class),
            Mockery::mock(ConsultantAppointmentAccess::class),
        );
        $authority = new CurrentCustomerAuthority(
            Mockery::mock(CustomerAccountLoginIdentityRepository::class),
            Mockery::mock(CustomerAccountRepository::class),
            $access,
            Mockery::mock(ProjectReadReferenceReader::class),
        );
        $contracts = new ReadScopedContract(
            Mockery::mock(ContractReadRepository::class),
            $authority,
            $access,
        );
        $handovers = Mockery::mock(ContractSiteHandoverRepository::class);
        $handovers->shouldReceive('recordAttachmentDeliveryCompleted')
            ->once()
            ->with('delivery-id', 'file-version-id', ['contract_id' => 'contract-id'], 8);
        $download = new DownloadContractSiteHandoverAttachment(
            $contracts,
            $authority,
            $handovers,
            Mockery::mock(FileVersionRepository::class),
            Mockery::mock(PrivateEvidenceDeliveryRepository::class),
            Mockery::mock(PrivateEvidenceObjectStore::class),
        );
        $stream = tmpfile();
        self::assertIsResource($stream);
        $delivery = new ContractHandoverAttachmentDelivery(
            'delivery-id', 'file-version-id', 'handover.pdf', $stream, 8, ['contract_id' => 'contract-id'],
        );

        $download->recordCompleted($delivery, 7, false);
        $download->recordCompleted($delivery, 8, true);
        $download->recordCompleted($delivery, 8, false);
        fclose($stream);
    }
}
