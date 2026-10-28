<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use Illuminate\Http\UploadedFile;

/** Mints an original Contractor FileVersion for one Grade D NCR response. */
final readonly class UploadGradeDSiteNcrResponseEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteGradeDNcrRepository $ncrs,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $ncrId, string $responseId, int $responseBusinessVersion, string $commandId, UploadedFile $file): array
    {
        $source = $this->source($user, $contractId, $ncrId, $responseId, $responseBusinessVersion);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $source['actorId'],
            uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'],
            owningRecordType: 'site-grade-d-ncr-response',
            owningRecordId: $responseId,
            businessVersion: $responseBusinessVersion,
            stillAuthorized: fn (bool $replay): bool => $this->source($user, $contractId, $ncrId, $responseId, $responseBusinessVersion) !== null,
            scopeCompanyId: $source['companyId'],
            scopeContractId: $contractId,
            evidenceKind: 'site-grade-d-ncr-response-evidence',
            commandContext: ['contractId' => $contractId, 'ncrId' => $ncrId, 'responseId' => $responseId],
        ));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record],
            'replayed' => ['status' => 'replayed', 'result' => $upload->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'denied'],
        };
    }

    /** @return array{actorId:string,companyId:string,projectId:string}|null */
    private function source(User $user, string $contractId, string $ncrId, string $responseId, int $responseBusinessVersion): ?array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null
            || $contract->awardedCompanyId !== $actor->company_id) {
            return null;
        }
        $ncr = $this->ncrs->ncr($ncrId);
        $latestResponse = $ncr === null ? null : $this->ncrs->latestResponse($ncr->id);
        $latestDecision = $ncr === null ? null : $this->ncrs->latestDecision($ncr->id);
        $nextResponseVersion = $latestResponse === null ? 1 : (
            $latestDecision !== null && $latestDecision->response_id === $latestResponse->id && $latestDecision->decision === 'further-instructions'
                ? (int) $latestResponse->business_version + 1
                : null
        );
        if ($ncr === null || $ncr->contract_id !== $contract->id || $ncr->project_id !== $contract->projectId
            || (int) $ncr->contract_business_version !== $contract->businessVersion
            || $nextResponseVersion === null || $responseBusinessVersion !== $nextResponseVersion || $this->ncrs->responseExists($responseId)) {
            return null;
        }
        if (! $this->access->allows(new ScopedAccessRequest(
            $actor->id,
            'site.ncr.respond',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            ['contractor-site-manager'],
            phase: 'Execution',
            discipline: $ncr->discipline,
            recordState: 'open',
        ))) {
            return null;
        }

        return ['actorId' => $actor->id, 'companyId' => $actor->company_id, 'projectId' => $contract->projectId];
    }
}
