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

/** Uploads a Contractor attachment only for the exact proposed immutable RFI question. */
final readonly class UploadSiteRfiQuestionAttachment
{
    private const ROLES = ['contractor-site-engineer'];

    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private UploadScopedEvidenceFileVersion $uploads) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $rfiId, string $commandId, UploadedFile $file): array
    {
        $source = $this->source($user, $contractId);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $source['actorId'], uploaderCompanyId: $source['companyId'], projectId: $source['projectId'],
            owningRecordType: 'site-rfi-question', owningRecordId: $rfiId, businessVersion: 1,
            stillAuthorized: fn (bool $replay): bool => $this->source($user, $contractId) !== null,
            scopeCompanyId: $source['companyId'], scopeContractId: $contractId, evidenceKind: 'site-rfi-question-attachment',
            commandContext: ['contractId' => $contractId, 'rfiId' => $rfiId, 'businessVersion' => 1],
        ));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record], 'replayed' => ['status' => 'replayed', 'result' => $upload->record], 'retry-conflict' => ['status' => 'retry-conflict'], default => ['status' => 'denied']
        };
    }

    /** @return array{actorId:string,companyId:string,projectId:string}|null */
    private function source(User $user, string $contractId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || ! $this->active($contract) || $account->company_id !== $contract->awardedCompanyId || ! $this->access->allows(new ScopedAccessRequest($account->id, 'site.rfi.submit', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), self::ROLES, phase: 'Execution', recordState: 'submitted'))) {
            return null;
        }

        return ['actorId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId];
    }

    private function active(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
