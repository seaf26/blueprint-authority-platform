<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\ContractSiteHandoverRepository;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

final readonly class UploadContractSiteHandoverAttachment
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ContractSiteHandoverRepository $handovers,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $contractId, string $handoverId, string $commandId, UploadedFile $file): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        $context = $this->lockedContext($user, $actor->id, $actor->company_id, $contractId, $handoverId);
        if ($context['status'] !== 'ready') {
            return $context;
        }

        $stillAuthorized = fn (bool $isReplay): bool => $this->lockedContext(
            $user,
            $actor->id,
            $actor->company_id,
            $contractId,
            $handoverId,
        )['status'] === 'ready';

        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $actor->id,
            uploaderCompanyId: $actor->company_id,
            projectId: $context['project_id'],
            owningRecordType: 'site-handover',
            owningRecordId: $handoverId,
            businessVersion: $context['business_version'],
            stillAuthorized: $stillAuthorized,
            // The download path resolves attachments by exact owner scope, which requires the uploader company.
            scopeCompanyId: $actor->company_id,
            scopeContractId: $contractId,
            onCreated: function (FileVersionMetadata $metadata) use ($user, $actor, $contractId, $handoverId, $commandId): void {
                $fresh = $this->lockedContext($user, $actor->id, $actor->company_id, $contractId, $handoverId);
                if ($fresh['status'] !== 'ready') {
                    throw new \RuntimeException('Handover attachment authority changed during upload.');
                }
                $this->handovers->recordAttachment([
                    'command_type' => 'contracts.site-handover.attach',
                    'command_id' => $commandId,
                    'actor_id' => $actor->id,
                    'company_id' => $actor->company_id,
                    'project_id' => $fresh['project_id'],
                    'contract_id' => $contractId,
                    'contract_record_version' => $fresh['contract_record_version'],
                    'handover_id' => $handoverId,
                    'handover_revision_id' => $fresh['handover_revision_id'],
                    'business_version' => $fresh['business_version'],
                    'file_version_id' => $metadata->id,
                    'evidence_refs' => [$metadata->evidenceRef],
                    'filename' => $metadata->filename,
                    'media_type' => $metadata->mediaType,
                    'role_id' => 'execution-resident-engineer',
                ]);
            },
            commandContext: ['contractId' => $contractId, 'handoverId' => $handoverId],
        ));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record],
            'replayed' => ['status' => 'replayed', 'result' => $upload->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'denied'],
        };
    }

    /** @return array<string,mixed> */
    private function lockedContext(User $user, string $actorId, string $companyId, string $contractId, string $handoverId): array
    {
        return DB::transaction(function () use ($user, $actorId, $companyId, $contractId, $handoverId): array {
            $account = $this->authority->customerAccountFor($user);
            if ($account === null || $account->id !== $actorId || $account->company_id !== $companyId) {
                return ['status' => 'denied'];
            }
            $contract = $this->handovers->contractForUpdate($contractId);
            if ($contract === null) {
                return ['status' => 'inaccessible'];
            }
            if ($contract['state'] !== 'Active') {
                return ['status' => 'contract-inactive'];
            }
            $handover = $this->handovers->handoverForUpdate($contractId, $handoverId);
            if ($handover === null) {
                return ['status' => 'inaccessible'];
            }
            $reference = is_string($contract['required_handover_ref'])
                ? json_decode($contract['required_handover_ref'], true, 512, JSON_THROW_ON_ERROR)
                : $contract['required_handover_ref'];
            if (! is_array($reference) || ($reference['recordId'] ?? null) !== $handoverId
                || (int) ($reference['businessVersion'] ?? 0) !== (int) $handover['business_version']) {
                return ['status' => 'stale-handover'];
            }
            $authorized = $this->access->allows(new ScopedAccessRequest(
                $actorId,
                'contract.handover.create',
                ScopedGrantScope::contract($contract['project_id'], $contractId),
                AppointmentRequirement::Execution,
                now(),
                ['execution-resident-engineer'],
                phase: 'Contracts',
                recordState: $contract['state'],
            ));
            if (! $authorized) {
                return ['status' => 'denied'];
            }
            if ($this->handovers->signatureRoles($handover['id']) !== []) {
                return ['status' => 'signatures-started'];
            }

            return [
                'status' => 'ready',
                'project_id' => $contract['project_id'],
                'business_version' => (int) $handover['business_version'],
                'contract_record_version' => (int) $contract['record_version'],
                'handover_revision_id' => $handover['id'],
            ];
        });
    }
}
