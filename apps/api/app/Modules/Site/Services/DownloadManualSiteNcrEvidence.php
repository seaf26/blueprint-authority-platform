<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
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
use App\Modules\Site\Repositories\Contracts\SiteManualNcrRepository;
use Illuminate\Support\Str;

/** Resolves and streams one exact NCR evidence FileVersion after a current record-read grant. */
final readonly class DownloadManualSiteNcrEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteManualNcrRepository $ncrs,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:SiteManualNcrEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $ncrId, string $kind, string $fileVersionId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $ncr = $this->ncrs->ncr($ncrId);
        if ($actor === null || ! $this->active($contract) || $ncr === null || $ncr->contract_id !== $contract->id
            || $ncr->project_id !== $contract->projectId || (int) $ncr->contract_business_version !== $contract->businessVersion) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->canRead($actor->id, $actor->company_id, $contract, $ncr->discipline, $ncr->state)) {
            return ['status' => 'inaccessible'];
        }
        $source = $this->source($ncr, $kind, $fileVersionId);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        if ($this->versions->findOriginalVersionForExactOwnerScope(
            $fileVersionId,
            $contract->projectId,
            $source['companyId'],
            $contract->id,
            $source['recordType'],
            $source['recordId'],
            $source['businessVersion'],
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
        $context = [
            'ncrId' => $ncr->id,
            'projectId' => $contract->projectId,
            'contractId' => $contract->id,
            'ownerRecordType' => $source['recordType'],
            'ownerRecordId' => $source['recordId'],
            'businessVersion' => $source['businessVersion'],
            'actorId' => $actor->id,
            'companyId' => $actor->company_id,
            'userId' => $user->id,
            'evidenceKind' => $kind,
        ];
        $this->audit($context, $fileVersionId, $deliveryId, 'site.ncr.evidence.download.started');

        return ['status' => 'ready', 'delivery' => new SiteManualNcrEvidenceDelivery($deliveryId, $fileVersionId, $metadata['filename'], $stream, $context)];
    }

    public function recordCompleted(SiteManualNcrEvidenceDelivery $delivery, mixed $bytesSent): void
    {
        if (is_int($bytesSent) && $bytesSent >= 0) {
            $this->audit($delivery->auditContext, $delivery->fileVersionId, $delivery->deliveryId, 'site.ncr.evidence.download.completed', $bytesSent);
        }
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int,companyId:string}|null */
    private function source(object $ncr, string $kind, string $fileVersionId): ?array
    {
        if ($kind === 'ncr') {
            return $this->matchEvidence($ncr->evidence_refs, $fileVersionId, 'site-ncr', $ncr->id, 1, $ncr->issuer_company_id);
        }
        if ($kind === 'response') {
            foreach ($this->ncrs->responsesForNcr($ncr->id) as $response) {
                $match = $this->matchEvidence($response->evidence_refs, $fileVersionId, 'site-ncr-response', $response->id, (int) $response->business_version, $response->submitted_by_company_id);
                if ($match !== null) {
                    return $match;
                }
            }
        }
        if ($kind === 'decision') {
            foreach ($this->ncrs->decisionsForNcr($ncr->id) as $decision) {
                $match = $this->matchEvidence($decision->evidence_refs, $fileVersionId, 'site-ncr-decision', $decision->id, (int) $decision->business_version, $decision->decided_by_company_id);
                if ($match !== null) {
                    return $match;
                }
            }
        }

        return null;
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int,companyId:string}|null */
    private function matchEvidence(string $json, string $fileVersionId, string $recordType, string $recordId, int $businessVersion, string $companyId): ?array
    {
        $refs = json_decode($json, true);
        if (! is_array($refs)) {
            return null;
        }
        foreach ($refs as $ref) {
            $owner = is_array($ref) ? ($ref['owningBusinessVersion'] ?? null) : null;
            if (is_array($owner) && ($ref['fileVersionId'] ?? null) === $fileVersionId
                && ($owner['recordType'] ?? null) === $recordType && ($owner['recordId'] ?? null) === $recordId
                && (int) ($owner['businessVersion'] ?? 0) === $businessVersion) {
                return ['recordType' => $recordType, 'recordId' => $recordId, 'businessVersion' => $businessVersion, 'companyId' => $companyId];
            }
        }

        return null;
    }

    private function canRead(string $actorId, string $companyId, SiteContractSnapshot $contract, string $discipline, string $state): bool
    {
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        $ownerCanRead = $companyId === $contract->ownerCompanyId
            && $this->access->allows(new ScopedAccessRequest($actorId, 'site.ncr.read', $scope, AppointmentRequirement::None, now(), ['owner-administrator', 'owner-ceo', 'owner-project-manager'], phase: 'Execution', discipline: $discipline, recordState: $state));
        if ($ownerCanRead) {
            return true;
        }

        $awardedContractorCanRead = $companyId === $contract->awardedCompanyId
            && $this->access->allows(new ScopedAccessRequest($actorId, 'site.ncr.read', $scope, AppointmentRequirement::None, now(), ['contractor-site-manager'], phase: 'Execution', discipline: $discipline, recordState: $state));
        if ($awardedContractorCanRead) {
            return true;
        }

        return $this->contracts->activeExecutionAppointmentId($companyId, $contract->projectId, $contract->id, now()) !== null
            && $this->access->allows(new ScopedAccessRequest($actorId, 'site.ncr.read', $scope, AppointmentRequirement::Execution, now(), ['execution-resident-engineer', 'execution-site-engineer'], phase: 'Execution', discipline: $discipline, recordState: $state));
    }

    private function active(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param array{ncrId:string,projectId:string,contractId:string,ownerRecordType:string,ownerRecordId:string,businessVersion:int,actorId:string,companyId:string,userId:int,evidenceKind:string} $context */
    private function audit(array $context, string $fileVersionId, string $deliveryId, string $action, ?int $bytesSent = null): void
    {
        $this->ncrs->appendAudit([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $context['actorId'],
            'company_id' => $context['companyId'],
            'project_id' => $context['projectId'],
            'record_id' => $context['ncrId'],
            'metadata' => json_encode(['fileVersionId' => $fileVersionId, 'deliveryId' => $deliveryId, 'kind' => $context['evidenceKind'], 'ownerRecordType' => $context['ownerRecordType'], 'ownerRecordId' => $context['ownerRecordId'], 'businessVersion' => $context['businessVersion'], 'userId' => $context['userId'], 'bytesSent' => $bytesSent], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
        ]);
    }
}
