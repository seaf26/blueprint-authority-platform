<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderSealedBidRepository;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class UploadSealedTenderBidEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ReadIssuedTenderDocuments $issuedDocuments,
        private TenderSealedBidRepository $bids,
        private UploadScopedEvidenceFileVersion $fileUploads,
        private TenderFinancialEnvelopeCipher $financialCipher,
    ) {}

    /** @param array{member_id: string, name: string, role: string}|null $teamMember
     * @return array<string, mixed>
     */
    public function execute(User $user, string $tenderId, string $commandId, string $envelope, UploadedFile $file, ?array $teamMember = null): array
    {
        if (! in_array($envelope, ['technical', 'financial', 'team_cv'], true)) {
            return ['status' => 'invalid-envelope'];
        }
        if ($envelope === 'financial') {
            return $this->uploadFinancialEnvelope($user, $tenderId, $commandId, $file);
        }
        if ($envelope === 'team_cv') {
            return $this->uploadTeamCv($user, $tenderId, $commandId, $file, $teamMember ?? []);
        }
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }
        if ($this->issuedDocuments->execute($user, $tenderId)['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }
        $context = DB::transaction(function () use ($actor, $tenderId, $envelope, $commandId): array {
            $package = $this->bids->packageForUpdate($tenderId);
            if ($package === null || $package['state'] !== 'published' || $package['owner_company_id'] === $actor->company_id) {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->authorizedRoles($actor->id, $package['project_id'], $tenderId);
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $registration = DB::table('tender_registrations')->where('tender_package_id', $tenderId)
                ->where('company_id', $actor->company_id)->where('state', 'registered')->lockForUpdate()->first();
            if ($registration === null) {
                return ['status' => 'inaccessible'];
            }
            $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->lockForUpdate()->first(['bid_deadline']);
            if ($configuration === null || now()->greaterThanOrEqualTo($configuration->bid_deadline)) {
                return ['status' => 'window-closed'];
            }
            if ($this->bids->bidForCompanyForUpdate($tenderId, $actor->company_id) !== null) {
                return ['status' => 'already-submitted'];
            }
            $draft = $this->bids->draftForCompanyForUpdate($tenderId, $actor->company_id);
            if ($draft === null) {
                $draft = $this->bids->createDraft([
                    'tender_id' => $tenderId, 'project_id' => $package['project_id'], 'company_id' => $actor->company_id,
                    'registration_id' => $registration->id, 'actor_id' => $actor->id, 'package_business_version' => (int) $package['business_version'],
                ]);
            }
            if ($draft['status'] !== 'open' || (int) $draft['package_business_version'] !== (int) $package['business_version']) {
                return ['status' => 'already-submitted'];
            }
            $draftEvidence = $this->bids->draftEvidenceForUpdate($draft['id']);
            $existing = $draftEvidence[$envelope] ?? null;
            if ($existing !== null && $existing['command_id'] !== $commandId) {
                return ['status' => 'envelope-already-uploaded'];
            }

            return [
                'status' => 'ready', 'draft_id' => $draft['id'], 'project_id' => $package['project_id'],
                'registration_id' => $registration->id, 'registration_business_version' => (int) $registration->business_version,
                'role_reference' => $roles[0],
            ];
        });
        if ($context['status'] !== 'ready') {
            return $context;
        }

        $outcome = $this->fileUploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $actor->id,
            uploaderCompanyId: $actor->company_id,
            projectId: $context['project_id'],
            owningRecordType: 'tender.bid',
            owningRecordId: $context['draft_id'],
            businessVersion: 1,
            stillAuthorized: function (bool $isReplay) use ($user, $actor, $tenderId, $context, $envelope, $commandId): bool {
                $currentActor = $this->authority->customerAccountFor($user);
                $package = $this->bids->packageForUpdate($tenderId);
                $draft = $this->bids->draftForCompanyForUpdate($tenderId, $actor->company_id);
                if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                    || ! in_array('Contractor', $currentActor->company->company_types, true)
                    || $package === null || $package['state'] !== 'published' || $draft === null || $draft['id'] !== $context['draft_id']
                    || $draft['status'] !== 'open' || $this->authorizedRoles($actor->id, $package['project_id'], $tenderId) === []
                    || $this->issuedDocuments->execute($user, $tenderId)['status'] !== 'ready') {
                    return false;
                }
                $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->first(['bid_deadline']);
                if ($configuration === null || now()->greaterThanOrEqualTo($configuration->bid_deadline)) {
                    return false;
                }
                $existing = $this->bids->draftEvidenceForUpdate($context['draft_id'])[$envelope] ?? null;

                return $isReplay ? ($existing !== null && $existing['command_id'] === $commandId)
                    : ($existing === null && $this->bids->bidForCompanyForUpdate($tenderId, $actor->company_id) === null);
            },
            scopeCompanyId: $actor->company_id,
            evidenceKind: 'sealed-bid-'.$envelope,
            scopeTenderId: $tenderId,
            onCreated: fn ($metadata) => $this->bids->recordDraftEvidence(
                $context['draft_id'], $envelope, $actor->id, $actor->company_id, $context['project_id'], $tenderId, $commandId, $metadata,
            ),
            commandContext: ['envelope' => $envelope, 'tenderId' => $tenderId, 'draftId' => $context['draft_id']],
        ));

        if (! in_array($outcome->status, ['created', 'replayed'], true) || $outcome->record === null) {
            return ['status' => $outcome->status];
        }

        return ['status' => $outcome->status, 'record' => [
            'draft_id' => $context['draft_id'], 'envelope' => $envelope, 'file_version_id' => $outcome->record['file_version_id'],
        ]];
    }

    /** @param array{member_id: string, name: string, role: string} $member
     * @return array<string, mixed>
     */
    private function uploadTeamCv(User $user, string $tenderId, string $commandId, UploadedFile $file, array $member): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true) || $this->issuedDocuments->execute($user, $tenderId)['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }
        $context = DB::transaction(function () use ($actor, $tenderId, $member, $commandId): array {
            $package = $this->bids->packageForUpdate($tenderId);
            if ($package === null || $package['state'] !== 'published' || $package['owner_company_id'] === $actor->company_id) {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->authorizedRoles($actor->id, $package['project_id'], $tenderId);
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $registration = DB::table('tender_registrations')->where('tender_package_id', $tenderId)->where('company_id', $actor->company_id)->where('state', 'registered')->lockForUpdate()->first();
            $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->lockForUpdate()->first(['bid_deadline']);
            if ($registration === null) {
                return ['status' => 'inaccessible'];
            }
            if ($configuration === null || now()->greaterThanOrEqualTo($configuration->bid_deadline)) {
                return ['status' => 'window-closed'];
            }
            if ($this->bids->bidForCompanyForUpdate($tenderId, $actor->company_id) !== null) {
                return ['status' => 'already-submitted'];
            }
            $draft = $this->bids->draftForCompanyForUpdate($tenderId, $actor->company_id);
            if ($draft === null) {
                $draft = $this->bids->createDraft(['tender_id' => $tenderId, 'project_id' => $package['project_id'], 'company_id' => $actor->company_id, 'registration_id' => $registration->id, 'actor_id' => $actor->id, 'package_business_version' => (int) $package['business_version']]);
            }
            if ($draft['status'] !== 'open' || (int) $draft['package_business_version'] !== (int) $package['business_version']) {
                return ['status' => 'already-submitted'];
            }
            $existing = $this->bids->draftTeamMember($draft['id'], $member['member_id']);
            if ($existing !== null && $existing['command_id'] !== $commandId) {
                return ['status' => 'member-cv-exists'];
            }

            return ['status' => 'ready', 'draft_id' => $draft['id'], 'project_id' => $package['project_id'], 'role_reference' => $roles[0], 'existing' => $existing];
        }, 3);
        if ($context['status'] !== 'ready') {
            return $context;
        }
        $outcome = $this->fileUploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $actor->id, uploaderCompanyId: $actor->company_id,
            projectId: $context['project_id'], owningRecordType: 'tender.bid-draft', owningRecordId: $context['draft_id'], businessVersion: 1,
            stillAuthorized: function (bool $replay) use ($user, $actor, $tenderId, $context, $member, $commandId): bool {
                $current = $this->authority->customerAccountFor($user);
                $draft = $this->bids->draftForCompanyForUpdate($tenderId, $actor->company_id);
                $package = $this->bids->packageForUpdate($tenderId);
                if ($current === null || $current->id !== $actor->id || $draft === null || $draft['id'] !== $context['draft_id'] || $draft['status'] !== 'open' || $package === null || $package['state'] !== 'published' || $this->authorizedRoles($actor->id, $package['project_id'], $tenderId) === []) {
                    return false;
                }
                $deadline = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->value('bid_deadline');
                if ($deadline === null || now()->greaterThanOrEqualTo($deadline)) {
                    return false;
                }
                $existing = $this->bids->draftTeamMember($context['draft_id'], $member['member_id']);

                return $replay ? $existing !== null && $existing['command_id'] === $commandId : $existing === null && $this->bids->bidForCompanyForUpdate($tenderId, $actor->company_id) === null;
            },
            scopeCompanyId: $actor->company_id, evidenceKind: 'tender-bid-team-cv', scopeTenderId: $tenderId,
            onCreated: function ($metadata) use ($context, $member, $actor, $tenderId, $commandId): void {
                $this->bids->recordDraftTeamMember($context['draft_id'], $member['member_id'], $member['name'], $member['role'], $metadata->id, $commandId);
                $at = now();
                $eventId = (string) Str::uuid();
                DB::table('tender_package_audits')->insert(['id' => (string) Str::uuid(), 'action' => 'tender.bid.team-cv-upload', 'actor_customer_account_id' => $actor->id, 'company_id' => $actor->company_id, 'project_id' => $context['project_id'], 'tender_package_id' => $tenderId, 'metadata' => json_encode(['draftId' => $context['draft_id'], 'memberId' => $member['member_id'], 'evidenceRef' => $metadata->evidenceRef], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
                DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => 'tender.bid-draft', 'aggregate_id' => $context['draft_id'], 'payload' => json_encode(['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'tender', 'version' => '1.0.0'], 'source' => ['recordType' => 'tender.bid-draft', 'recordId' => $context['draft_id'], 'businessVersion' => 1], 'scope' => ['projectId' => $context['project_id'], 'companyId' => $actor->company_id, 'tenderId' => $tenderId], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $actor->id, 'organisationId' => $actor->company_id, 'roleReference' => 'contractor-estimator'], 'correlationId' => (string) Str::uuid(), 'causationId' => $commandId, 'payload' => ['kind' => 'workflow-transition', 'transition' => 'tender.bid.team-cv-upload', 'result' => ['recordType' => 'tender.bid-draft', 'recordId' => $context['draft_id'], 'businessVersion' => 1], 'evidenceRefs' => [$metadata->evidenceRef]]], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
            },
            commandContext: ['tenderId' => $tenderId, 'draftId' => $context['draft_id'], 'memberId' => $member['member_id'], 'envelope' => 'team_cv'],
        ));
        if (! in_array($outcome->status, ['created', 'replayed'], true) || $outcome->record === null) {
            return ['status' => $outcome->status];
        }

        return ['status' => $outcome->status, 'record' => ['draft_id' => $context['draft_id'], 'member_id' => $member['member_id'], 'name' => trim($member['name']), 'role' => trim($member['role']), 'cv_file_version_id' => $outcome->record['file_version_id'], 'cv_version' => 1]];
    }

    /** @return list<string> */
    private function authorizedRoles(string $accountId, string $projectId, string $tenderId): array
    {
        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $accountId, 'tender.bid.submit', ScopedGrantScope::tender($projectId, $tenderId), AppointmentRequirement::None,
            now(), ['contractor-estimator'], phase: 'Tender', recordState: 'published',
        ));
    }

    /** @return array<string,mixed> */
    private function uploadFinancialEnvelope(User $user, string $tenderId, string $commandId, UploadedFile $file): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }
        if ($this->issuedDocuments->execute($user, $tenderId)['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }
        $package = $this->bids->packageById($tenderId);
        if ($package === null || $package['state'] !== 'published' || $package['owner_company_id'] === $actor->company_id) {
            return ['status' => 'inaccessible'];
        }
        if ($this->authorizedRoles($actor->id, $package['project_id'], $tenderId) === []) {
            return ['status' => 'denied'];
        }
        $sourcePath = $file->getRealPath();
        $plaintext = $sourcePath === false || ! $file->isValid() ? false : file_get_contents($sourcePath);
        if (! is_string($plaintext)) {
            return ['status' => 'source-unavailable'];
        }
        $contentSha256 = hash('sha256', $plaintext);
        try {
            $sealed = $this->financialCipher->seal($plaintext, $tenderId, $package['project_id'], $actor->company_id);
        } catch (TenderFinancialEnvelopeKeyUnavailable) {
            return ['status' => 'financial-key-unavailable'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $commandId, $contentSha256, $sealed): array {
            $package = $this->bids->packageForUpdate($tenderId);
            if ($package === null || $package['state'] !== 'published' || $package['owner_company_id'] === $actor->company_id
                || $this->issuedDocuments->execute($user, $tenderId)['status'] !== 'ready') {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->authorizedRoles($actor->id, $package['project_id'], $tenderId);
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $registration = DB::table('tender_registrations')->where('tender_package_id', $tenderId)
                ->where('company_id', $actor->company_id)->where('state', 'registered')->lockForUpdate()->first();
            if ($registration === null) {
                return ['status' => 'inaccessible'];
            }
            $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->lockForUpdate()->first(['bid_deadline']);
            if ($configuration === null || now()->greaterThanOrEqualTo($configuration->bid_deadline)) {
                return ['status' => 'window-closed'];
            }
            if ($this->bids->bidForCompanyForUpdate($tenderId, $actor->company_id) !== null) {
                return ['status' => 'already-submitted'];
            }
            $draft = $this->bids->draftForCompanyForUpdate($tenderId, $actor->company_id);
            if ($draft === null) {
                $draft = $this->bids->createDraft([
                    'tender_id' => $tenderId, 'project_id' => $package['project_id'], 'company_id' => $actor->company_id,
                    'registration_id' => $registration->id, 'actor_id' => $actor->id, 'package_business_version' => (int) $package['business_version'],
                ]);
            }
            if ($draft['status'] !== 'open' || (int) $draft['package_business_version'] !== (int) $package['business_version']) {
                return ['status' => 'already-submitted'];
            }
            $existing = $this->bids->financialEnvelopeForDraftForUpdate($draft['id']);
            if ($existing !== null) {
                return $existing['command_id'] === $commandId && hash_equals($existing['content_sha256'], $contentSha256)
                    ? ['status' => 'replayed', 'record' => $this->financialRecord($draft['id'], $existing['id'])]
                    : ($existing['command_id'] === $commandId ? ['status' => 'retry-conflict'] : ['status' => 'envelope-already-uploaded']);
            }
            $record = $this->bids->recordFinancialDraftEnvelope([
                'draft_id' => $draft['id'], 'tender_id' => $tenderId, 'project_id' => $package['project_id'],
                'company_id' => $actor->company_id, 'registration_id' => $registration->id, 'actor_id' => $actor->id, 'command_id' => $commandId,
                'content_sha256' => $contentSha256, 'ciphertext' => $sealed->ciphertext, 'nonce' => $sealed->nonce, 'authentication_tag' => $sealed->authenticationTag,
            ]);

            return ['status' => 'created', 'record' => $this->financialRecord($draft['id'], $record['id'])];
        });
    }

    /** @return array{draft_id:string,envelope:string,financial_envelope_id:string} */
    private function financialRecord(string $draftId, string $envelopeId): array
    {
        return ['draft_id' => $draftId, 'envelope' => 'financial', 'financial_envelope_id' => $envelopeId];
    }
}
