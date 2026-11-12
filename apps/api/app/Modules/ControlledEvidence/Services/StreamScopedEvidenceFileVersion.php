<?php

namespace App\Modules\ControlledEvidence\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedEvidenceContentDelivery;
use App\Modules\ControlledEvidence\DTOs\ScopedEvidenceExportRequest;
use App\Modules\ControlledEvidence\Repositories\Contracts\ScopedEvidenceContentDeliveryRepository;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Str;
use Throwable;

final readonly class StreamScopedEvidenceFileVersion
{
    public function __construct(
        private CurrentCustomerAuthority $customers,
        private ExportScopedEvidenceFileVersion $authorization,
        private PrivateEvidenceObjectStore $objects,
        private ScopedEvidenceContentDeliveryRepository $deliveries,
    ) {}

    /** @return array{status:string,delivery?:ScopedEvidenceContentDelivery} */
    public function execute(User $user, ScopedEvidenceExportRequest $request): array
    {
        $account = $this->customers->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        $metadata = $this->authorization->resolve($request);
        $currentAccount = $this->customers->customerAccountFor($user);
        if ($metadata === null || $currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
            return ['status' => 'denied'];
        }

        $scope = $metadata->evidenceRef['scope'] ?? null;
        $owner = $metadata->evidenceRef['owningBusinessVersion'] ?? null;
        if ($metadata->lifecycle !== 'original' || $metadata->replacesFileVersionId !== null
            || ! is_array($scope) || ($scope['projectId'] ?? null) !== $request->projectId
            || (isset($scope['companyId']) && $scope['companyId'] !== $account->company_id)
            || (isset($scope['contractId']) && $scope['contractId'] !== $request->contractId)
            || isset($scope['tenderId'])
            || ! is_array($owner) || ($owner['recordType'] ?? null) !== $request->owningRecordType
            || ($owner['recordId'] ?? null) !== $request->owningRecordId
            || ($owner['businessVersion'] ?? null) !== $request->businessVersion) {
            return ['status' => 'denied'];
        }

        $objectVersionId = $metadata->evidenceRef['objectVersionId'] ?? null;
        $checksum = $metadata->evidenceRef['checksumSha256'] ?? null;
        if (! is_string($objectVersionId) || $objectVersionId === '' || ! is_string($checksum) || ! preg_match('/^[a-f0-9]{64}$/', $checksum)) {
            return ['status' => 'unavailable'];
        }
        $stream = $this->objects->open($objectVersionId, $checksum);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        $expectedBytes = PrivateEvidenceStreamCompletion::expectedBytes($stream);
        if ($expectedBytes === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $deliveryId = (string) Str::uuid();
        $context = [
            'project_id' => $request->projectId,
            'contract_id' => $request->contractId,
            'owning_record_type' => $request->owningRecordType,
            'owning_record_id' => $request->owningRecordId,
            'business_version' => $request->businessVersion,
            'actor_user_id' => (int) $user->getAuthIdentifier(),
            'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
        ];
        try {
            $this->deliveries->recordStarted($deliveryId, $metadata->id, $context);
        } catch (Throwable $exception) {
            fclose($stream);
            throw $exception;
        }

        return ['status' => 'ready', 'delivery' => new ScopedEvidenceContentDelivery(
            $deliveryId, $metadata->id, $metadata->filename, $stream, $expectedBytes, $context,
        )];
    }

    public function recordCompleted(ScopedEvidenceContentDelivery $delivery, int|false $bytesSent, bool $connectionAborted): void
    {
        if (! is_int($bytesSent) || $bytesSent !== $delivery->expectedBytes
            || ! PrivateEvidenceStreamCompletion::isComplete($delivery->stream, $bytesSent, $connectionAborted)) {
            return;
        }
        $this->deliveries->recordCompleted($delivery->deliveryId, $delivery->fileVersionId, $delivery->auditContext, $bytesSent);
    }
}
