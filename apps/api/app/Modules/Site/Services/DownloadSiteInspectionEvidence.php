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
        $decisionOwner = $read['status'] === 'ready'
            ? $this->gradeDecisionEvidenceOwner($inspection, $fileVersionId, $read['data'])
            : null;
        $readableEvidence = $readableEvidence || $decisionOwner !== null;
        $sourceBusinessVersion = $this->evidenceBusinessVersion($inspection->evidence_refs, $inspectionId, $fileVersionId);
        $sourceOwner = $sourceBusinessVersion === null
            ? $decisionOwner
            : [$contract->awardedCompanyId, $sourceBusinessVersion, 'inspection-request'];
        if (! $readableEvidence || $sourceOwner === null || $this->versions->findOriginalVersionForOwner(
            $fileVersionId,
            $contract->projectId,
            $sourceOwner[0],
            $sourceOwner[2],
            $inspectionId,
            $sourceOwner[1],
            $contract->id,
        ) === null) {
            return ['status' => 'inaccessible'];
        }
        $businessVersion = $sourceOwner[1];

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

    private function evidenceBusinessVersion(?string $refsJson, string $inspectionId, string $fileVersionId): ?int
    {
        // evidence_refs is nullable: an inspection may have no Contractor-submitted evidence.
        if ($refsJson === null) {
            return null;
        }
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

    /** @param array<string,mixed> $scopedData
     * @return array{0:string,1:int,2:string}|null
     */
    private function gradeDecisionEvidenceOwner(object $inspection, string $fileVersionId, array $scopedData): ?array
    {
        $gradeC = $this->inspections->gradeCDecisionForInspection($inspection->id);
        $gradeD = $this->inspections->gradeDDecisionForInspection($inspection->id);
        if ($gradeC !== null && $gradeD !== null) {
            return null;
        }
        $decision = $gradeC ?? $gradeD;
        $projected = $scopedData['decision'] ?? null;
        if ($decision === null || ! is_array($projected)
            || ($projected['ref']['recordId'] ?? null) !== $decision->id
            || ! in_array($fileVersionId, $projected['photoFileVersionIds'] ?? [], true)
            || $decision->inspection_request_id !== $inspection->id
            || $decision->project_id !== $inspection->project_id
            || $decision->contract_id !== $inspection->contract_id
            || (int) $decision->contract_business_version !== (int) $inspection->contract_business_version) {
            return null;
        }

        try {
            $refs = json_decode((string) $decision->inspection_photo_evidence_refs, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return null;
        }
        if (! is_array($refs) || ! array_is_list($refs)) {
            return null;
        }

        foreach ($refs as $ref) {
            $owner = is_array($ref) ? ($ref['owningBusinessVersion'] ?? null) : null;
            $scope = is_array($ref) ? ($ref['scope'] ?? null) : null;
            $version = is_array($owner) ? ($owner['businessVersion'] ?? null) : null;
            if (! is_array($owner) || ! is_array($scope) || ($ref['fileVersionId'] ?? null) !== $fileVersionId
                || ($owner['recordType'] ?? null) !== 'inspection-evidence'
                || ($owner['recordId'] ?? null) !== $inspection->id
                || ! is_int($version) || $version < 1
                || ($scope['projectId'] ?? null) !== $inspection->project_id
                || ($scope['contractId'] ?? null) !== $inspection->contract_id
                || ($scope['companyId'] ?? null) !== $decision->consultant_company_id) {
                continue;
            }

            return [$decision->consultant_company_id, $version, 'inspection-evidence'];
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
