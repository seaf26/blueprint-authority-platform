<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Support\Str;

/** Delivers one original inspection-request FileVersion after the scoped inspection read succeeds. */
final readonly class DownloadSiteInspectionEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private SiteContractSourceReader $contracts,
        private SiteInspectionRepository $inspections,
        private ReadScopedSiteInspection $scopedRead,
        private ReadSiteGradeDisputeContext $disputeContextRead,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:SiteInspectionEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $inspectionId, string $fileVersionId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $inspection = $this->inspections->inspection($inspectionId);
        if ($actor === null || $contract === null || $inspection === null
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null
            || $inspection->contract_id !== $contract->id || $inspection->project_id !== $contract->projectId
            || (int) $inspection->contract_business_version !== $contract->businessVersion) {
            return ['status' => 'inaccessible'];
        }

        $read = $this->scopedRead->read($user, $contract->projectId, $contract->id, $inspectionId);
        $readableEvidence = $read['status'] === 'ready' && in_array($fileVersionId, $read['data']['evidenceFileVersionIds'], true);
        if (! $readableEvidence) {
            $disputeContext = $this->disputeContextRead->read($user, $contract->projectId, $contract->id, $inspectionId);
            $readableEvidence = $disputeContext['status'] === 'ready'
                && in_array($fileVersionId, $disputeContext['context']['evidenceFileVersionIds'], true);
        }
        if (! $readableEvidence) {
            return ['status' => 'inaccessible'];
        }
        $businessVersion = $this->evidenceBusinessVersion($inspection->evidence_refs, $inspectionId, $fileVersionId);
        if ($businessVersion === null || $this->versions->findOriginalVersionForOwner(
            $fileVersionId,
            $contract->projectId,
            $contract->awardedCompanyId,
            'inspection-request',
            $inspectionId,
            $businessVersion,
            $contract->id,
        ) === null) {
            return ['status' => 'inaccessible'];
        }

        $metadata = $this->privateFiles->findOriginal($fileVersionId, $contract->projectId);
        $stream = $metadata === null ? false : $this->objects->open($metadata['object_version_id'], $metadata['checksum_sha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }

        $deliveryId = (string) Str::uuid();
        $auditContext = [
            'projectId' => $contract->projectId,
            'contractId' => $contract->id,
            'inspectionId' => $inspectionId,
            'businessVersion' => $businessVersion,
            'actorId' => $actor->id,
            'companyId' => $actor->company_id,
            'userId' => $user->id,
        ];
        $this->audit($auditContext, $fileVersionId, $deliveryId, 'site.ir.evidence.download.started');

        return ['status' => 'ready', 'delivery' => new SiteInspectionEvidenceDelivery($deliveryId, $inspectionId, $fileVersionId, $metadata['filename'], $stream, $auditContext)];
    }

    public function recordCompleted(SiteInspectionEvidenceDelivery $delivery, mixed $bytesSent): void
    {
        if (is_int($bytesSent) && $bytesSent >= 0) {
            $this->audit($delivery->auditContext, $delivery->fileVersionId, $delivery->deliveryId, 'site.ir.evidence.download.completed', $bytesSent);
        }
    }

    private function evidenceBusinessVersion(string $refsJson, string $inspectionId, string $fileVersionId): ?int
    {
        $refs = json_decode($refsJson, true);
        if (! is_array($refs)) {
            return null;
        }
        foreach ($refs as $ref) {
            $owner = is_array($ref) ? ($ref['owningBusinessVersion'] ?? null) : null;
            $version = is_array($owner) ? ($owner['businessVersion'] ?? null) : null;
            if (is_array($owner) && ($ref['fileVersionId'] ?? null) === $fileVersionId
                && ($owner['recordType'] ?? null) === 'inspection-request'
                && ($owner['recordId'] ?? null) === $inspectionId
                && is_int($version) && $version > 0) {
                return $version;
            }
        }

        return null;
    }

    /** @param array<string,mixed> $context */
    private function audit(array $context, string $fileVersionId, string $deliveryId, string $action, ?int $bytesSent = null): void
    {
        $this->inspections->appendAudit([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $context['actorId'],
            'company_id' => $context['companyId'],
            'project_id' => $context['projectId'],
            'record_id' => $context['inspectionId'],
            'metadata' => json_encode(['fileVersionId' => $fileVersionId, 'deliveryId' => $deliveryId, 'businessVersion' => $context['businessVersion'], 'userId' => $context['userId'], 'bytesSent' => $bytesSent], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
        ]);
    }
}
