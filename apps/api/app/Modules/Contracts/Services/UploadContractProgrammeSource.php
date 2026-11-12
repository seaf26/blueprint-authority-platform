<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\AcceptedLetterOfAwardReference;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

final readonly class UploadContractProgrammeSource
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private UploadScopedEvidenceFileVersion $uploads) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $contractId, string $programmeId, int $version, string $commandId, UploadedFile $file): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $context = $this->context($user, $actor->id, $actor->company_id, $contractId, $programmeId, $version);
        if ($context === null) {
            return ['status' => 'denied'];
        }
        $stillAuthorized = fn (bool $replay): bool => $this->context($user, $actor->id, $actor->company_id, $contractId, $programmeId, $version) !== null;
        $result = $this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $actor->id, uploaderCompanyId: $actor->company_id,
            projectId: $context['project_id'], owningRecordType: 'contract-programme', owningRecordId: $programmeId,
            businessVersion: $version, stillAuthorized: $stillAuthorized, scopeContractId: $contractId,
            commandContext: ['contractId' => $contractId, 'programmeId' => $programmeId, 'businessVersion' => $version],
        ));

        return match ($result->status) {
            'created' => ['status' => 'created', 'data' => $result->record],
            'replayed' => ['status' => 'replayed', 'data' => $result->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'denied'],
        };
    }

    /** @return array{project_id:string}|null */
    private function context(User $user, string $actorId, string $companyId, string $contractId, string $programmeId, int $version): ?array
    {
        return DB::transaction(function () use ($user, $actorId, $companyId, $contractId, $programmeId, $version): ?array {
            $account = $this->authority->customerAccountFor($user);
            if ($account === null || $account->id !== $actorId || $account->company_id !== $companyId) {
                return null;
            }
            $contract = DB::table('contracts')->where('id', $contractId)->lockForUpdate()->first();
            $acceptedLoa = AcceptedLetterOfAwardReference::from($contract->accepted_loa_ref ?? null);
            if ($contract === null || $contract->awarded_company_id !== $companyId || ! in_array($contract->state, ['Draft', 'Active'], true) || $acceptedLoa === null) {
                return null;
            }
            $revision = DB::table('contract_programme_revisions')->where('contract_id', $contractId)->where('programme_id', $programmeId)->where('business_version', $version)->first();
            if ($revision === null || $revision->status !== 'Draft') {
                return null;
            }
            $allowed = $this->access->allows(new ScopedAccessRequest($actorId, 'contract.programme.submit', ScopedGrantScope::contract($contract->project_id, $contractId), AppointmentRequirement::None, now(), ['contractor-site-manager'], phase: 'Contracts', recordState: $contract->state));

            return $allowed ? ['project_id' => $contract->project_id] : null;
        });
    }
}
