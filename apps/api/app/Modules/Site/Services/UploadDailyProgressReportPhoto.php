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
use Illuminate\Http\UploadedFile;

/** Uploads one Contractor-owned image to the exact proposed daily-report business record. */
final readonly class UploadDailyProgressReportPhoto
{
    /** @var list<string> */
    private const SUBMIT_ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $reportId, int $businessVersion, string $commandId, UploadedFile $file): array
    {
        if (! in_array($file->getMimeType(), ['image/jpeg', 'image/png', 'image/webp'], true)) {
            return ['status' => 'invalid-file'];
        }
        $source = $this->source($user, $contractId, $businessVersion);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $source['actorId'], uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'], owningRecordType: 'daily-report-photo', owningRecordId: $reportId, businessVersion: $businessVersion,
            stillAuthorized: fn (bool $isReplay): bool => $this->source($user, $contractId, $businessVersion) !== null,
            scopeCompanyId: $source['companyId'], scopeContractId: $contractId, evidenceKind: 'daily-report-photo',
            commandContext: ['contractId' => $contractId, 'reportId' => $reportId, 'businessVersion' => $businessVersion],
        ));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record],
            'replayed' => ['status' => 'replayed', 'result' => $upload->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'denied'],
        };
    }

    /** @return array{actorId:string,companyId:string,projectId:string}|null */
    private function source(User $user, string $contractId, int $businessVersion): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $permission = $businessVersion === 1 ? 'site.daily-report.submit' : 'site.daily-report.revise';
        $recordState = $businessVersion === 1 ? 'draft' : 'issued';
        if ($account === null || ! $this->siteIsAvailable($contract) || $account->company_id !== $contract->awardedCompanyId
            || $this->contracts->completedCurrentHandoverForSite($contractId, $contract->businessVersion) === null
            || ! $this->access->allows(new ScopedAccessRequest($account->id, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), self::SUBMIT_ROLES, phase: 'Execution', recordState: $recordState))) {
            return null;
        }

        return ['actorId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId];
    }

    private function siteIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
