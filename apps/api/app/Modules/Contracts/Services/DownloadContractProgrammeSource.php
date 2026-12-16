<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\ContractProgrammeSourceDelivery;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Delivers one pinned original programme source after current contract and role checks. */
final readonly class DownloadContractProgrammeSource
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:ContractProgrammeSourceDelivery} */
    public function execute(User $user, string $contractId, string $programmeId, int $businessVersion, string $fileVersionId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = DB::table('contracts')->where('id', $contractId)->first();
        if ($actor === null || $contract === null) {
            return ['status' => 'inaccessible'];
        }

        $roles = [];
        if ($actor->company_id === $contract->awarded_company_id) {
            $roles = [...$roles, ...$this->authorizedRoles($actor->id, $contract, $contractId, AppointmentRequirement::None, ['contractor-site-manager'])];
        }
        if ($actor->company_id === $contract->owner_company_id) {
            $roles = [...$roles, ...$this->authorizedRoles($actor->id, $contract, $contractId, AppointmentRequirement::None, ['owner-project-manager'])];
            // The owner CEO may open the programme file too (owner decision 16 Dec).
            $roles = [...$roles, ...$this->authorizedRoles($actor->id, $contract, $contractId, AppointmentRequirement::None, ['owner-ceo'], 'contract.read')];
        }
        if (! in_array($actor->company_id, [$contract->owner_company_id, $contract->awarded_company_id], true)) {
            $roles = [...$roles, ...$this->authorizedRoles($actor->id, $contract, $contractId, AppointmentRequirement::Execution, ['execution-resident-engineer', 'execution-scheduler'])];
        }
        if ($roles === []) {
            return ['status' => 'inaccessible'];
        }

        $revision = DB::table('contract_programme_revisions')
            ->where('contract_id', $contractId)
            ->where('programme_id', $programmeId)
            ->where('business_version', $businessVersion)
            ->where('source_file_version_id', $fileVersionId)
            ->first(['id']);
        if ($revision === null) {
            return ['status' => 'inaccessible'];
        }

        $file = DB::table('controlled_file_versions')
            ->where('file_version_id', $fileVersionId)
            ->where('project_id', $contract->project_id)
            ->where('uploader_company_id', $contract->awarded_company_id)
            ->where('scope_company_id', $contract->awarded_company_id)
            ->where('scope_contract_id', $contractId)
            ->where('owning_record_type', 'contract-programme')
            ->where('owning_record_id', $programmeId)
            ->where('owning_business_version', $businessVersion)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->first(['uploader_company_id']);
        if ($file === null) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->versions->findOriginalVersionForOwner(
            $fileVersionId,
            $contract->project_id,
            $file->uploader_company_id,
            'contract-programme',
            $programmeId,
            $businessVersion,
            $contractId,
        );
        if ($metadata === null || $metadata->id !== $fileVersionId || $metadata->lifecycle !== 'original' || $metadata->replacesFileVersionId !== null) {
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
        $stat = fstat($stream);
        $expectedBytes = is_array($stat) ? $stat['size'] : null;
        if (! is_int($expectedBytes) || $expectedBytes < 0) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $delivery = new ContractProgrammeSourceDelivery(
            (string) Str::uuid(), $contractId, $programmeId, $businessVersion, $fileVersionId,
            $metadata->filename, $stream, $expectedBytes, $actor->id, $actor->company_id,
            (int) $user->getAuthIdentifier(), $contract->project_id,
        );
        try {
            $this->recordDelivery($delivery, 'started');
        } catch (\Throwable $exception) {
            fclose($stream);
            throw $exception;
        }

        return ['status' => 'ready', 'delivery' => $delivery];
    }

    public function recordCompleted(ContractProgrammeSourceDelivery $delivery, int|false $bytesSent, bool $connectionAborted): void
    {
        if (! PrivateEvidenceStreamCompletion::isComplete($delivery->stream, $bytesSent, $connectionAborted)) {
            return;
        }
        $this->recordDelivery($delivery, 'completed', $bytesSent);
    }

    private function recordDelivery(ContractProgrammeSourceDelivery $delivery, string $stage, ?int $bytesSent = null): void
    {
        $now = now();
        DB::table('contract_programme_audits')->insert([
            'id' => (string) Str::uuid(), 'event_id' => (string) Str::uuid(),
            'contract_id' => $delivery->contractId,
            'project_id' => $delivery->projectId,
            'actor_customer_account_id' => $delivery->actorAccountId,
            'programme_id' => $delivery->programmeId,
            'business_version' => $delivery->businessVersion,
            'action' => 'contracts.programme.source.download.'.$stage,
            'metadata' => json_encode([
                'fileVersionId' => $delivery->fileVersionId,
                'deliveryId' => $delivery->deliveryId,
                'actorCompanyId' => $delivery->actorCompanyId,
                'actorUserId' => $delivery->actorUserId,
                'bytesSent' => $bytesSent,
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $now,
            'created_at' => $now,
        ]);
    }

    /**
     * @param  list<string>  $allowedRoles
     * @return list<string>
     */
    private function authorizedRoles(string $actorId, object $contract, string $contractId, AppointmentRequirement $appointment, array $allowedRoles, string $permission = 'contract.programme.read'): array
    {
        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actorId,
            $permission,
            ScopedGrantScope::contract($contract->project_id, $contractId),
            $appointment,
            now(),
            $allowedRoles,
            phase: 'Contracts',
            recordState: $contract->state,
        ));
    }
}
