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

/** Uploads one private original FileVersion for an Owner-verified system outage. */
final readonly class UploadSiteSystemOutageEvidence
{
    /** @var list<string> */
    private const ROLES = ['owner-administrator'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array{status:string,result?:array<string,string>} */
    public function execute(User $user, string $contractId, string $outageId, string $commandId, UploadedFile $file): array
    {
        $source = $this->source($user, $contractId);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }

        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $source['actorId'],
            uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'],
            owningRecordType: 'system-outage',
            owningRecordId: $outageId,
            businessVersion: 1,
            stillAuthorized: fn (bool $isReplay): bool => $this->source($user, $contractId) !== null,
            scopeCompanyId: $source['companyId'],
            scopeContractId: $contractId,
            evidenceKind: 'system-outage',
            commandContext: ['contractId' => $contractId, 'outageId' => $outageId, 'businessVersion' => 1],
        ));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record],
            'replayed' => ['status' => 'replayed', 'result' => $upload->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'inaccessible'],
        };
    }

    /** @return array{actorId:string,companyId:string,projectId:string}|null */
    private function source(User $user, string $contractId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || ! $this->siteIsAvailable($contract)
            || $account->company_id !== $contract->ownerCompanyId
            || ! $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'site.outage.verify',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::ROLES,
                phase: 'Execution',
                recordState: 'verified',
            ))) {
            return null;
        }

        return ['actorId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId];
    }

    private function siteIsAvailable(SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
