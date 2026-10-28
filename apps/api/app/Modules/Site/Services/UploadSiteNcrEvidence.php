<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteManualNcrRepository;
use Illuminate\Http\UploadedFile;

/** Uploads exact-version manual-NCR evidence only for its authorised workflow action. */
final readonly class UploadSiteNcrEvidence
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private SiteManualNcrRepository $ncrs, private UploadScopedEvidenceFileVersion $uploads) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $ncrId, string $kind, string $recordId, ?string $discipline, string $commandId, UploadedFile $file): array
    {
        $source = $this->source($user, $contractId, $ncrId, $kind, $recordId, $discipline);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $source['actorId'],
            uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'],
            owningRecordType: $source['recordType'],
            owningRecordId: $recordId,
            businessVersion: $source['businessVersion'],
            stillAuthorized: fn (bool $replay): bool => $this->source($user, $contractId, $ncrId, $kind, $recordId, $discipline) !== null,
            scopeCompanyId: $source['companyId'],
            scopeContractId: $contractId,
            evidenceKind: $source['evidenceKind'],
            commandContext: ['contractId' => $contractId, 'ncrId' => $ncrId, 'kind' => $kind, 'recordId' => $recordId, 'businessVersion' => $source['businessVersion']],
        ));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record], 'replayed' => ['status' => 'replayed', 'result' => $upload->record], 'retry-conflict' => ['status' => 'retry-conflict'], default => ['status' => 'denied'],
        };
    }

    /** @return array{actorId:string,companyId:string,projectId:string,recordType:string,businessVersion:int,evidenceKind:string}|null */
    private function source(User $user, string $contractId, string $ncrId, string $kind, string $recordId, ?string $discipline): ?array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || ! $this->active($contract) || $recordId === '') {
            return null;
        }
        $permission = match ($kind) {
            'ncr' => 'site.ncr.raise', 'response' => 'site.ncr.respond', 'decision' => 'site.ncr.close', default => null
        };
        $role = match ($kind) {
            'ncr' => 'execution-resident-engineer', 'response' => 'contractor-site-manager', 'decision' => 'execution-site-engineer', default => null
        };
        $recordType = match ($kind) {
            'ncr' => 'site-ncr', 'response' => 'site-ncr-response', 'decision' => 'site-ncr-decision', default => null
        };
        $evidenceKind = match ($kind) {
            'ncr' => 'site-ncr-evidence', 'response' => 'site-ncr-response-evidence', 'decision' => 'site-ncr-decision-evidence', default => null
        };
        if ($permission === null || $role === null || $recordType === null || $evidenceKind === null) {
            return null;
        }
        $ncr = $this->ncrs->ncr($ncrId);
        $discipline = $ncr !== null ? $ncr->discipline : $discipline;
        if (! is_string($discipline) || $discipline === '') {
            return null;
        }
        if ($kind === 'ncr' && $ncr !== null) {
            return null;
        }
        if ($kind !== 'ncr' && ($ncr === null || $ncr->contract_id !== $contract->id || $ncr->project_id !== $contract->projectId || $ncr->state !== 'open')) {
            return null;
        }
        if ($kind === 'response' && ($actor->company_id !== $contract->awardedCompanyId || $this->ncrs->responseExists($recordId))) {
            return null;
        }
        if ($kind === 'decision' && $this->ncrs->decisionExists($recordId)) {
            return null;
        }
        $appointment = $kind === 'response' ? AppointmentRequirement::None : AppointmentRequirement::Execution;
        $recordState = $ncr !== null ? $ncr->state : 'open';
        if (! $this->access->allows(new ScopedAccessRequest($actor->id, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id), $appointment, now(), [$role], phase: 'Execution', discipline: $discipline, recordState: $recordState))) {
            return null;
        }
        $businessVersion = $kind === 'response' ? (($this->ncrs->latestResponse($ncrId) === null ? 0 : (int) $this->ncrs->latestResponse($ncrId)->business_version) + 1) : 1;

        return ['actorId' => $actor->id, 'companyId' => $actor->company_id, 'projectId' => $contract->projectId, 'recordType' => $recordType, 'businessVersion' => $businessVersion, 'evidenceKind' => $evidenceKind];
    }

    private function active(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available' && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }
}
