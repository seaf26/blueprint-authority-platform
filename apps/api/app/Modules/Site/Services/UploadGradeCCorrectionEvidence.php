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

/** Mints only a Contractor-owned original version for the next Grade C follow-up version. */
final readonly class UploadGradeCCorrectionEvidence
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
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }
        $context = $this->context($account->id, $account->company_id, $inspectionId);
        if ($context['status'] !== 'ready') {
            return $context;
        }

        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $account->id,
            uploaderCompanyId: $account->company_id,
            projectId: $context['project_id'],
            owningRecordType: 'inspection-request',
            owningRecordId: $inspectionId,
            businessVersion: $context['business_version'],
            stillAuthorized: function (bool $isReplay) use ($user, $account, $inspectionId): bool {
                $currentAccount = $this->authority->customerAccountFor($user);

                return $currentAccount !== null && $currentAccount->id === $account->id
                    && $currentAccount->company_id === $account->company_id
                    && $this->context($currentAccount->id, $currentAccount->company_id, $inspectionId)['status'] === 'ready';
            },
            scopeCompanyId: $account->company_id,
            scopeContractId: $context['contract_id'],
            evidenceKind: 'correction-evidence',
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
    private function context(string $accountId, string $companyId, string $inspectionId): array
    {
        $inspection = $this->inspections->inspectionForUpdate($inspectionId);
        if ($inspection === null || $inspection->state !== 'correction-required' || $inspection->predecessor_inspection_request_id === null
            || $this->inspections->gradeCDecisionForCorrection($inspectionId) === null) {
            return ['status' => 'inaccessible'];
        }
        $contract = $this->contracts->contractForSite($inspection->contract_id);
        if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $companyId !== $contract->awardedCompanyId || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null
            || ! $this->access->allows(new ScopedAccessRequest($accountId, 'site.ir.submit', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), ['contractor-site-engineer'], phase: 'Execution', discipline: $inspection->discipline, recordState: 'correction-required'))) {
            return ['status' => 'denied'];
        }
        if (! SiteGradeDisputeReleaseGate::allows($inspection)) {
            return ['status' => 'release-required'];
        }

        return ['status' => 'ready', 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'business_version' => ((int) $inspection->business_version) + 1];
    }
}
