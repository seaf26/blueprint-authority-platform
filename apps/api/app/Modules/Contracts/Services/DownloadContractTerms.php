<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedEvidenceContentDelivery;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\ScopedEvidenceContentDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** Streams only the exact original terms FileVersion pinned by the currently readable Contract. */
final readonly class DownloadContractTerms
{
    public function __construct(
        private ReadScopedContract $contracts,
        private CurrentCustomerAuthority $authority,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
        private ScopedEvidenceContentDeliveryRepository $deliveries,
    ) {}

    /** @return array{status:string,delivery?:ScopedEvidenceContentDelivery} */
    public function execute(User $user, string $contractId): array
    {
        $read = $this->contracts->execute($user, $contractId);
        if ($read === null) {
            return ['status' => 'inaccessible'];
        }

        $contract = DB::table('contracts')->where('id', $contractId)->first();
        if ($contract === null || $contract->state !== $read['state']) {
            return ['status' => 'inaccessible'];
        }

        $fileVersionId = $contract->terms_file_version_id;
        if (! is_string($fileVersionId) || ! Str::isUuid($fileVersionId)) {
            return ['status' => 'inaccessible'];
        }

        $metadata = DB::table('controlled_file_versions')
            ->where('file_version_id', $fileVersionId)
            ->where('project_id', $contract->project_id)
            ->where('scope_contract_id', $contractId)
            ->where('owning_record_type', 'contract-terms')
            ->where('owning_record_id', $contractId)
            // The contract pins this exact file version; later business versions (for example the inspection SLA step) keep it.
            ->where('owning_business_version', '<=', $read['business_version'])
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->first(['uploader_company_id']);
        if ($metadata === null) {
            return ['status' => 'inaccessible'];
        }

        $current = $this->contracts->execute($user, $contractId);
        $fresh = DB::table('contracts')->where('id', $contractId)->first();
        if ($current === null || $fresh === null
            || $current['business_version'] !== $read['business_version']
            || $fresh->terms_file_version_id !== $fileVersionId
            || $fresh->project_id !== $contract->project_id) {
            return ['status' => 'inaccessible'];
        }

        $private = $this->privateFiles->findOriginal($fileVersionId, $contract->project_id);
        if ($private === null) {
            return ['status' => 'unavailable'];
        }
        $stream = $this->objects->open($private['object_version_id'], $private['checksum_sha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        $expectedBytes = PrivateEvidenceStreamCompletion::expectedBytes($stream);
        if ($expectedBytes === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            fclose($stream);

            return ['status' => 'inaccessible'];
        }

        $deliveryId = (string) Str::uuid();
        $context = [
            'project_id' => $contract->project_id,
            'contract_id' => $contractId,
            'owning_record_type' => 'contract-terms',
            'owning_record_id' => $contractId,
            'business_version' => (int) $read['business_version'],
            'actor_user_id' => (int) $user->getAuthIdentifier(),
            'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
        ];
        try {
            $this->deliveries->recordStarted($deliveryId, $fileVersionId, $context);
        } catch (Throwable $exception) {
            fclose($stream);
            throw $exception;
        }

        return ['status' => 'ready', 'delivery' => new ScopedEvidenceContentDelivery(
            $deliveryId, $fileVersionId, $private['filename'], $stream, $expectedBytes, $context,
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
