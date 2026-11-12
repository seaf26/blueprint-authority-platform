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
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Http\UploadedFile;

/** Records a Consultant photo against the exact claimed inspection version; no browser-supplied owner pins are accepted. */
final readonly class UploadClaimedInspectionPhoto
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteInspectionRepository $inspections,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function execute(User $user, string $inspectionId, string $commandId, UploadedFile $file): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! str_starts_with((string) $file->getMimeType(), 'image/')) {
            return ['status' => 'denied'];
        }
        $context = $this->context($actor->id, $actor->company_id, $inspectionId);
        if ($context['status'] !== 'ready') {
            return $context;
        }

        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $actor->id,
            uploaderCompanyId: $actor->company_id,
            projectId: $context['project_id'],
            owningRecordType: 'inspection-evidence',
            owningRecordId: $inspectionId,
            businessVersion: $context['business_version'],
            stillAuthorized: fn (bool $isReplay): bool => $this->context($actor->id, $actor->company_id, $inspectionId)['status'] === 'ready',
            scopeCompanyId: $actor->company_id,
            scopeContractId: $context['contract_id'],
            evidenceKind: 'inspection-photo',
            commandContext: ['inspectionId' => $inspectionId],
        ));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record],
            'replayed' => ['status' => 'replayed', 'result' => $upload->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'denied'],
        };
    }

    /** @return array{status:string,project_id?:string,contract_id?:string,business_version?:int} */
    private function context(string $actorId, string $companyId, string $inspectionId): array
    {
        $inspection = $this->inspections->inspectionForUpdate($inspectionId);
        if ($inspection === null || $inspection->state !== 'claimed') {
            return ['status' => 'inaccessible'];
        }
        $claim = $this->inspections->claimForRequest($inspectionId);
        $contract = $this->contracts->contractForSite($inspection->contract_id);
        if ($claim === null || $claim->customer_account_id !== $actorId || $claim->consultant_company_id !== $companyId
            || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || (int) $inspection->contract_business_version !== $contract->businessVersion
            || $this->contracts->activeExecutionAppointmentId($companyId, $contract->projectId, $contract->id, now()) === null
            || ! $this->access->allows(new ScopedAccessRequest($actorId, 'site.ir.grade-c', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::Execution, now(), ['execution-site-engineer'], phase: 'Execution', discipline: $inspection->discipline, recordState: 'claimed'))) {
            return ['status' => 'denied'];
        }
        if (! SiteGradeDisputeReleaseGate::allows($inspection)) {
            return ['status' => 'release-required'];
        }

        return ['status' => 'ready', 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'business_version' => (int) $inspection->business_version];
    }
}
