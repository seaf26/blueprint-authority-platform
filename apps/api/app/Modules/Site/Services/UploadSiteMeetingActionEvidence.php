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
use App\Modules\Site\Repositories\Contracts\SiteMeetingMinutesRepository;
use Illuminate\Http\UploadedFile;

/** Uploads private exact-version evidence owned by the assigned action owner. */
final readonly class UploadSiteMeetingActionEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteMeetingMinutesRepository $minutes,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $minutesId, string $actionId, string $commandId, UploadedFile $file): array
    {
        $source = $this->source($user, $contractId, $minutesId, $actionId);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $source['actorId'], uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'], owningRecordType: 'site-meeting-action', owningRecordId: $actionId,
            businessVersion: $source['businessVersion'],
            stillAuthorized: fn (bool $replay): bool => $this->source($user, $contractId, $minutesId, $actionId) !== null,
            scopeCompanyId: $source['companyId'], scopeContractId: $contractId, evidenceKind: 'site-meeting-action',
            commandContext: ['contractId' => $contractId, 'meetingMinutesId' => $minutesId, 'actionId' => $actionId, 'businessVersion' => $source['businessVersion']],
        ));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record],
            'replayed' => ['status' => 'replayed', 'result' => $upload->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'denied'],
        };
    }

    /** @return array{actorId:string,companyId:string,projectId:string,businessVersion:int}|null */
    private function source(User $user, string $contractId, string $minutesId, string $actionId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $minutes = $this->minutes->minutes($minutesId);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $minutes === null || $minutes->contract_id !== $contractId
            || $contract === null || ! $this->siteIsAvailable($contract) || $minutes->project_id !== $contract->projectId
            || (int) $minutes->contract_business_version !== $contract->businessVersion
            || $this->contracts->completedCurrentHandoverForSite($contractId, $contract->businessVersion) === null) {
            return null;
        }
        $action = $this->minutes->actionForUpdate($actionId);
        if ($action === null || $action->meeting_minutes_id !== $minutesId || $action->owner_customer_account_id !== $account->id
            || $action->owner_company_id !== $account->company_id || $action->completed_at !== null
            || ! $this->access->allows(new ScopedAccessRequest(
                $account->id, 'site.meeting.action.complete', ScopedGrantScope::contract($contract->projectId, $contractId),
                AppointmentRequirement::None, now(), phase: 'Execution',
            ))) {
            return null;
        }

        return [
            'actorId' => $account->id, 'companyId' => $account->company_id,
            'projectId' => $contract->projectId, 'businessVersion' => (int) $action->business_version,
        ];
    }

    private function siteIsAvailable(SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
