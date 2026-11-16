<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteRfiAttachmentAuditRepository;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use Illuminate\Support\Str;

/** Delivers an exact immutable Site RFI attachment only to the submitting Contractor account. */
final readonly class DownloadSiteRfiAttachment
{
    /** @var list<string> */
    private const ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteRfiRepository $rfis,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
        private SiteRfiAttachmentAuditRepository $audits,
    ) {}

    /** @return array{status:string,delivery?:SiteRfiAttachmentDelivery} */
    public function execute(User $user, string $contractId, string $rfiId, string $kind, string $fileVersionId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $rfi = $this->rfis->rfi($rfiId);
        if ($actor === null || $contract === null || $contract->state !== 'Active' || $rfi === null
            || $rfi->contract_id !== $contract->id || $rfi->project_id !== $contract->projectId
            || $rfi->submitted_by_customer_account_id !== $actor->id) {
            return ['status' => 'inaccessible'];
        }

        $readable = $this->access->allows(new ScopedAccessRequest(
            $actor->id, 'site.rfi.read', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), self::ROLES,
            phase: 'Execution', recordState: $rfi->state,
        ));
        if (! $readable) {
            return ['status' => 'inaccessible'];
        }

        $ownerType = $kind === 'question' ? 'site-rfi-question' : ($kind === 'answer' ? 'site-rfi-answer' : null);
        $answer = $kind === 'answer' ? $this->rfis->answer($rfi->id) : null;
        if ($kind === 'answer' && $answer === null) {
            return ['status' => 'inaccessible'];
        }
        $ownerId = $kind === 'question' ? $rfi->id : ($answer === null ? null : $answer->id);
        $ownerCompanyId = $kind === 'question' ? $rfi->submitted_by_company_id : ($answer === null ? null : $answer->responded_by_company_id);
        $businessVersion = $kind === 'question' ? 1 : ($answer === null ? 0 : (int) $answer->business_version);
        if ($ownerType === null || ! is_string($ownerId) || ! is_string($ownerCompanyId) || $businessVersion < 1) {
            return ['status' => 'inaccessible'];
        }

        $refs = json_decode((string) ($kind === 'question' ? $rfi->attachment_refs : $answer->attachment_refs), true);
        $member = is_array($refs) && collect($refs)->contains(static fn ($ref): bool => is_array($ref)
            && ($ref['fileVersionId'] ?? null) === $fileVersionId
            && ($ref['owningBusinessVersion']['recordType'] ?? null) === $ownerType
            && ($ref['owningBusinessVersion']['recordId'] ?? null) === $ownerId
            && ($ref['owningBusinessVersion']['businessVersion'] ?? null) === $businessVersion);
        if (! $member || $this->versions->findOriginalVersionForOwner($fileVersionId, $contract->projectId, $ownerCompanyId, $ownerType, $ownerId, $businessVersion, $contract->id) === null) {
            return ['status' => 'inaccessible'];
        }

        $metadata = $this->privateFiles->findOriginal($fileVersionId, $contract->projectId);
        $stream = $metadata === null ? false : $this->objects->open($metadata['object_version_id'], $metadata['checksum_sha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        if (PrivateEvidenceStreamCompletion::expectedBytes($stream) === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $context = ['project_id' => $contract->projectId, 'contract_id' => $contract->id, 'rfi_id' => $rfi->id,
            'owning_record_type' => $ownerType, 'owning_record_id' => $ownerId, 'business_version' => $businessVersion,
            'actor_user_id' => $user->id, 'actor_customer_account_id' => $actor->id, 'company_id' => $actor->company_id];
        $deliveryId = (string) Str::uuid();
        $this->audits->recordStarted($deliveryId, $fileVersionId, $context);

        return ['status' => 'ready', 'delivery' => new SiteRfiAttachmentDelivery($deliveryId, $fileVersionId, $metadata['filename'], $stream, $context)];
    }

    public function recordCompleted(SiteRfiAttachmentDelivery $delivery, mixed $bytesSent): void
    {
        if (is_int($bytesSent) && $bytesSent >= 0) {
            $this->audits->recordCompleted($delivery->deliveryId, $delivery->fileVersionId, $delivery->auditContext, $bytesSent);
        }
    }
}
