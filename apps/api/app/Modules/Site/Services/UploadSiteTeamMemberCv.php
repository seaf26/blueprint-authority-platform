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
use App\Modules\Site\Repositories\Contracts\SiteTeamApprovalRepository;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class UploadSiteTeamMemberCv
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private SiteTeamApprovalRepository $teams, private UploadScopedEvidenceFileVersion $uploads) {}

    /** @return array<string, mixed> */
    public function execute(User $user, string $contractId, string $memberId, int $teamVersion, string $commandId, UploadedFile $file): array
    {
        $source = $this->source($user, $contractId);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        $duplicateVersion = false;
        $cvVersion = 0;
        $outcome = $this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $source['actorId'], uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'], owningRecordType: 'site.team-change', owningRecordId: $memberId, businessVersion: $teamVersion,
            stillAuthorized: function (bool $replay) use ($user, $contractId, $memberId, $teamVersion, $commandId, &$duplicateVersion, &$cvVersion): bool {
                return $this->sourceForUpload($user, $contractId, $memberId, $teamVersion, $commandId, $replay, $duplicateVersion, $cvVersion) !== null;
            },
            scopeCompanyId: $source['companyId'], scopeContractId: $contractId, evidenceKind: 'site-team-cv',
            onCreated: function ($metadata) use ($source, $contractId, $memberId, $teamVersion, $commandId, &$cvVersion): void {
                $at = now();
                $eventId = (string) Str::uuid();
                $this->teams->createSiteTeamCvVersion(['file_version_id' => $metadata->id, 'contract_id' => $contractId, 'project_id' => $source['projectId'], 'company_id' => $source['companyId'], 'member_id' => $memberId, 'team_version' => $teamVersion, 'cv_version' => $cvVersion, 'command_id' => $commandId, 'created_at' => $at]);
                DB::table('site_audits')->insert(['id' => (string) Str::uuid(), 'action' => 'site.team.cv.upload', 'actor_customer_account_id' => $source['actorId'], 'company_id' => $source['companyId'], 'project_id' => $source['projectId'], 'record_id' => $memberId, 'metadata' => json_encode(['contractId' => $contractId, 'memberId' => $memberId, 'teamVersion' => $teamVersion, 'cvVersion' => $cvVersion, 'cvFileVersionId' => $metadata->id, 'evidenceRef' => $metadata->evidenceRef], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
                $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'site', 'version' => '1.0.0'], 'source' => ['recordType' => 'site.team-member-cv', 'recordId' => $metadata->id, 'businessVersion' => $teamVersion], 'scope' => ['projectId' => $source['projectId'], 'contractId' => $contractId, 'companyId' => $source['companyId']], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $source['actorId'], 'organisationId' => $source['companyId'], 'roleReference' => 'contractor-site-manager'], 'correlationId' => (string) Str::uuid(), 'causationId' => $commandId, 'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.team.cv.upload', 'result' => ['recordType' => 'site.team-member-cv', 'recordId' => $metadata->id, 'businessVersion' => $teamVersion], 'evidenceRefs' => [$metadata->evidenceRef]]];
                DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => 'site.team-member-cv', 'aggregate_id' => $metadata->id, 'scope_company_id' => $source['companyId'], 'scope_project_id' => $source['projectId'], 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
            },
            commandContext: ['contractId' => $contractId, 'memberId' => $memberId, 'teamVersion' => $teamVersion],
        ));

        return match ($outcome->status) {
            'created' => ['status' => 'uploaded', 'result' => ['member_id' => $memberId, 'team_version' => $teamVersion, 'cv_file_version_id' => $outcome->record['file_version_id'], 'cv_version' => $cvVersion]],
            'replayed' => ['status' => 'replayed', 'result' => ['member_id' => $memberId, 'team_version' => $teamVersion, 'cv_file_version_id' => $outcome->record['file_version_id'], 'cv_version' => $cvVersion]],
            'retry-conflict' => ['status' => 'retry-conflict'], default => ['status' => $duplicateVersion ? 'cv-version-exists' : 'denied'],
        };
    }

    /** @return array{actorId:string,companyId:string,projectId:string}|null */
    private function sourceForUpload(User $user, string $contractId, string $memberId, int $teamVersion, string $commandId, bool $replay, bool &$duplicateVersion, int &$cvVersion): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSiteForUpdate($contractId);
        if ($account === null || ! $this->active($contract) || $account->company_id !== $contract->awardedCompanyId || ! $this->access->allows(new ScopedAccessRequest($account->id, 'site.team.change.request', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), ['contractor-site-manager'], phase: 'Execution', recordState: 'Active'))) {
            return null;
        }
        if ($replay) {
            $cvVersion = $this->teams->siteTeamCvVersionForCommand($commandId) ?? 0;
            if ($cvVersion < 1) {
                return null;
            }

            return ['actorId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId];
        }
        $duplicateVersion = DB::table('controlled_file_versions')
            ->where('project_id', $contract->projectId)
            ->where('scope_contract_id', $contract->id)
            ->where('scope_company_id', $account->company_id)
            ->where('owning_record_type', 'site.team-change')
            ->where('owning_record_id', $memberId)
            ->where('owning_business_version', $teamVersion)
            ->where('evidence_kind', 'site-team-cv')
            ->exists();
        if ($duplicateVersion) {
            return null;
        }
        $cvVersion = $this->teams->nextSiteTeamCvVersion($contractId, $memberId);

        return ['actorId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId];
    }

    /** @return array{actorId:string,companyId:string,projectId:string}|null */
    private function source(User $user, string $contractId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || ! $this->active($contract) || $account->company_id !== $contract->awardedCompanyId || ! $this->access->allows(new ScopedAccessRequest($account->id, 'site.team.change.request', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), ['contractor-site-manager'], phase: 'Execution', recordState: 'Active'))) {
            return null;
        }

        return ['actorId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId];
    }

    private function active(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active';
    }
}
