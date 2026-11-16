<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Support\Str;

/** Delivers one exact version of a Grade C follow-up file shown by the scoped parent IR read. */
final readonly class DownloadGradeCCorrectionEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private SiteContractSourceReader $contracts,
        private SiteInspectionRepository $inspections,
        private ReadScopedSiteInspection $scopedRead,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:SiteInspectionEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $parentInspectionId, string $correctionInspectionId, string $fileVersionId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $parent = $this->inspections->inspection($parentInspectionId);
        $correction = $this->inspections->inspection($correctionInspectionId);
        if ($actor === null || $contract === null || $parent === null || $correction === null
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null
            || $parent->contract_id !== $contract->id || $parent->project_id !== $contract->projectId
            || $correction->contract_id !== $contract->id || $correction->project_id !== $contract->projectId
            || $correction->predecessor_inspection_request_id !== $parentInspectionId
            || (int) $parent->contract_business_version !== $contract->businessVersion
            || (int) $correction->contract_business_version !== $contract->businessVersion) {
            return ['status' => 'inaccessible'];
        }

        $read = $this->scopedRead->read($user, $contract->projectId, $contract->id, $parentInspectionId);
        $followUp = $read['data']['correctionFollowUp'] ?? null;
        if ($read['status'] !== 'ready' || ! is_array($followUp)
            || ($followUp['ref']['recordId'] ?? null) !== $correctionInspectionId
            || ! in_array($fileVersionId, $followUp['evidenceFileVersionIds'] ?? [], true)) {
            return ['status' => 'inaccessible'];
        }

        $businessVersion = (int) $correction->business_version;
        if (! $this->isExactCorrectionEvidence($correctionInspectionId, $fileVersionId, $businessVersion)
            || $this->versions->findOriginalVersionForOwner(
                $fileVersionId,
                $contract->projectId,
                $contract->awardedCompanyId,
                'inspection-request',
                $correctionInspectionId,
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
        if (PrivateEvidenceStreamCompletion::expectedBytes($stream) === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $deliveryId = (string) Str::uuid();
        $auditContext = [
            'projectId' => $contract->projectId,
            'contractId' => $contract->id,
            'inspectionId' => $correctionInspectionId,
            'parentInspectionId' => $parentInspectionId,
            'businessVersion' => $businessVersion,
            'actorId' => $actor->id,
            'companyId' => $actor->company_id,
            'userId' => $user->id,
        ];
        $this->audit($auditContext, $fileVersionId, $deliveryId, 'site.ir.correction-evidence.download.started');

        return ['status' => 'ready', 'delivery' => new SiteInspectionEvidenceDelivery($deliveryId, $correctionInspectionId, $fileVersionId, $metadata['filename'], $stream, $auditContext)];
    }

    public function recordCompleted(SiteInspectionEvidenceDelivery $delivery, mixed $bytesSent): void
    {
        if (is_int($bytesSent) && $bytesSent >= 0) {
            $this->audit($delivery->auditContext, $delivery->fileVersionId, $delivery->deliveryId, 'site.ir.correction-evidence.download.completed', $bytesSent);
        }
    }

    private function isExactCorrectionEvidence(string $inspectionId, string $fileVersionId, int $businessVersion): bool
    {
        foreach ($this->inspections->correctionEvidenceForInspection($inspectionId, $businessVersion) as $row) {
            if ($row->file_version_id !== $fileVersionId || (int) $row->business_version !== $businessVersion) {
                continue;
            }
            $ref = json_decode((string) $row->evidence_ref, true);
            $owner = is_array($ref) ? ($ref['owningBusinessVersion'] ?? null) : null;
            if (is_array($owner) && ($ref['fileVersionId'] ?? null) === $fileVersionId
                && ($owner['recordType'] ?? null) === 'inspection-request'
                && ($owner['recordId'] ?? null) === $inspectionId
                && (int) ($owner['businessVersion'] ?? 0) === $businessVersion) {
                return true;
            }
        }

        return false;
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
            'metadata' => json_encode(['fileVersionId' => $fileVersionId, 'deliveryId' => $deliveryId, 'parentInspectionId' => $context['parentInspectionId'], 'businessVersion' => $context['businessVersion'], 'userId' => $context['userId'], 'bytesSent' => $bytesSent], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
        ]);
    }
}
