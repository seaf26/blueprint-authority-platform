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
use App\Modules\Tender\Repositories\Contracts\TenderAddendumRepository;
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
        private TenderAddendumRepository $addenda,
        private UploadScopedEvidenceFileVersion $fileUploads,
        private TenderFinancialEnvelopeCipher $financialCipher,
    ) {}

    /** @param array{member_id?: string, name?: string, role?: string, bid_id?: string}|null $teamMember
     * @return array<string, mixed>
     */
    public function execute(User $user, string $tenderId, string $commandId, string $envelope, UploadedFile $file, ?array $teamMember = null): array
    {
        if (! in_array($envelope, ['technical', 'financial', 'team_cv', 'revision_technical', 'revision_financial'], true)) {
            return ['status' => 'invalid-envelope'];
        }
        if ($envelope === 'revision_technical') {
            return $this->uploadRevisionTechnicalEvidence($user, $tenderId, $commandId, $file, $teamMember['bid_id'] ?? '');
        }
        if ($envelope === 'financial') {
            return $this->uploadFinancialEnvelope($user, $tenderId, $commandId, $file, null);
        }
        if ($envelope === 'revision_financial') {
            return $this->uploadFinancialEnvelope($user, $tenderId, $commandId, $file, $teamMember['bid_id'] ?? '');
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
        $context = DB::transaction(function () use ($user, $actor, $tenderId, $envelope, $commandId): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || ! in_array('Contractor', $currentActor->company->company_types, true)) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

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
            $deadline = $this->currentBidDeadline($tenderId, $configuration?->bid_deadline);
            if ($deadline === null || now()->greaterThanOrEqualTo($deadline)) {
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
                $deadline = $this->currentBidDeadline($tenderId, $configuration?->bid_deadline);
                if ($deadline === null || now()->greaterThanOrEqualTo($deadline)) {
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

    /** @return array<string,mixed> */
    private function uploadRevisionTechnicalEvidence(User $user, string $tenderId, string $commandId, UploadedFile $file, string $bidId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }
        if ($this->issuedDocuments->execute($user, $tenderId)['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }
        $context = DB::transaction(function () use ($user, $actor, $tenderId, $bidId): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || ! in_array('Contractor', $currentActor->company->company_types, true)) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $package = $this->bids->packageForUpdate($tenderId);
            if ($package === null || $package['state'] !== 'published' || $package['owner_company_id'] === $actor->company_id) {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->authorizedRoles($actor->id, $package['project_id'], $tenderId);
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $registration = DB::table('tender_registrations')->where('tender_package_id', $tenderId)->where('company_id', $actor->company_id)
                ->where('state', 'registered')->lockForUpdate()->first(['id']);
            $bid = $this->bids->bidForCompanyForUpdate($tenderId, $actor->company_id);
            $current = $bid === null ? null : $this->bids->currentBidVersion($tenderId, $actor->company_id);
            $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->lockForUpdate()->first(['bid_deadline']);
            $deadline = $this->currentBidDeadline($tenderId, $configuration?->bid_deadline);
            if ($registration === null || $bid === null || $bid['id'] !== $bidId || $current === null) {
                return ['status' => 'inaccessible'];
            }
            if ($deadline === null || now()->greaterThanOrEqualTo($deadline)) {
                return ['status' => 'window-closed'];
            }

            return ['status' => 'ready', 'project_id' => $package['project_id'], 'current_version' => (int) $current['business_version'], 'role_reference' => $roles[0]];
        });
        if ($context['status'] !== 'ready') {
            return $context;
        }

        $outcome = $this->fileUploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $actor->id, uploaderCompanyId: $actor->company_id,
            projectId: $context['project_id'], owningRecordType: 'tender.bid', owningRecordId: $bidId,
            businessVersion: $context['current_version'] + 1, stillAuthorized: function () use ($user, $actor, $tenderId, $bidId, $context): bool {
                $currentActor = $this->authority->customerAccountFor($user);
                $package = $this->bids->packageForUpdate($tenderId);
                $bid = $this->bids->bidForCompanyForUpdate($tenderId, $actor->company_id);
                $current = $bid === null ? null : $this->bids->currentBidVersion($tenderId, $actor->company_id);
                $registered = DB::table('tender_registrations')->where('tender_package_id', $tenderId)
                    ->where('company_id', $actor->company_id)->where('state', 'registered')->exists();
                $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->first(['bid_deadline']);
                $deadline = $this->currentBidDeadline($tenderId, $configuration?->bid_deadline);

                return $currentActor?->id === $actor->id && $currentActor->company_id === $actor->company_id
                    && in_array('Contractor', $currentActor->company->company_types, true)
                    && $package !== null && $package['state'] === 'published' && $bid !== null && $bid['id'] === $bidId
                    && $registered
                    && $current !== null && (int) $current['business_version'] === $context['current_version']
                    && $deadline !== null && now()->lessThan($deadline)
                    && $this->authorizedRoles($actor->id, $package['project_id'], $tenderId) !== []
                    && $this->issuedDocuments->execute($user, $tenderId)['status'] === 'ready';
            },
            scopeCompanyId: $actor->company_id, evidenceKind: 'sealed-bid-revision-technical', scopeTenderId: $tenderId,
            commandContext: ['envelope' => 'revision_technical', 'tenderId' => $tenderId, 'bidId' => $bidId],
        ));
        if (! in_array($outcome->status, ['created', 'replayed'], true) || $outcome->record === null) {
            return ['status' => $outcome->status];
        }

        return ['status' => $outcome->status, 'record' => ['bid_id' => $bidId, 'envelope' => 'revision_technical', 'file_version_id' => $outcome->record['file_version_id']]];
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
        $context = DB::transaction(function () use ($user, $actor, $tenderId, $member, $commandId): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || ! in_array('Contractor', $currentActor->company->company_types, true)) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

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
            $deadline = $this->currentBidDeadline($tenderId, $configuration?->bid_deadline);
            if ($deadline === null || now()->greaterThanOrEqualTo($deadline)) {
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
                if ($current === null || $current->id !== $actor->id || $current->company_id !== $actor->company_id
                    || ! in_array('Contractor', $current->company->company_types, true)
                    || $draft === null || $draft['id'] !== $context['draft_id'] || $draft['status'] !== 'open'
                    || $package === null || $package['state'] !== 'published'
                    || $this->authorizedRoles($actor->id, $package['project_id'], $tenderId) === []) {
                    return false;
                }
                $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->first(['bid_deadline']);
                $deadline = $this->currentBidDeadline($tenderId, $configuration?->bid_deadline);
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
    private function uploadFinancialEnvelope(User $user, string $tenderId, string $commandId, UploadedFile $file, ?string $revisionBidId): array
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

        return $this->sealFinancialPlaintext($user, $tenderId, $commandId, $plaintext, $revisionBidId);
    }

    /**
     * Seals given bytes as this company's financial envelope, with the same checks as a file upload.
     * Spec 358 part 2: the priced BOQ sheet is sealed this way, so submit and opening stay unchanged.
     *
     * @return array<string, mixed>
     */
    public function sealFinancialPlaintext(User $user, string $tenderId, string $commandId, string $plaintext, ?string $revisionBidId = null): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }
        $contentSha256 = hash('sha256', $plaintext);

        try {
            return DB::transaction(function () use ($user, $actor, $tenderId, $commandId, $contentSha256, $plaintext, $revisionBidId): array {
                $currentActor = $this->authority->customerAccountFor($user);
                if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                    || ! in_array('Contractor', $currentActor->company->company_types, true)) {
                    return ['status' => 'denied'];
                }
                $actor = $currentActor;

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
                $existingCommand = $this->bids->financialEnvelopeByCommandForUpdate($commandId);
                if ($existingCommand !== null) {
                    $sameBidderDraft = DB::table('tender_bid_drafts')->where('id', $existingCommand['draft_id'])
                        ->where('tender_package_id', $tenderId)->where('project_id', $package['project_id'])
                        ->where('company_id', $actor->company_id)->where('registration_id', $registration->id)->exists();
                    $sameRequest = $sameBidderDraft
                        && $existingCommand['tender_package_id'] === $tenderId
                        && $existingCommand['project_id'] === $package['project_id']
                        && $existingCommand['company_id'] === $actor->company_id
                        && $existingCommand['registration_id'] === $registration->id
                        && $existingCommand['created_by_customer_account_id'] === $actor->id
                        && ($existingCommand['revision_for_bid_id'] ?? null) === $revisionBidId
                        && hash_equals($existingCommand['content_sha256'], $contentSha256);

                    return $sameRequest
                        ? ['status' => 'replayed', 'record' => $this->financialRecord($existingCommand['draft_id'], $existingCommand['id'], $revisionBidId === null ? 'financial' : 'revision_financial')]
                        : ['status' => 'retry-conflict'];
                }
                $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->lockForUpdate()->first(['bid_deadline']);
                $deadline = $this->currentBidDeadline($tenderId, $configuration?->bid_deadline);
                if ($deadline === null || now()->greaterThanOrEqualTo($deadline)) {
                    return ['status' => 'window-closed'];
                }
                $bid = $this->bids->bidForCompanyForUpdate($tenderId, $actor->company_id);
                if ($revisionBidId === null && $bid !== null) {
                    return ['status' => 'already-submitted'];
                }
                if ($revisionBidId !== null) {
                    $current = $this->bids->currentBidVersion($tenderId, $actor->company_id);
                    if ($bid === null || $bid['id'] !== $revisionBidId || $current === null || $current['bid_id'] !== $revisionBidId
                        || $this->addenda->hasUnacknowledgedRecipientAddenda($tenderId, $actor->company_id)) {
                        return ['status' => 'stale-bid'];
                    }
                }
                $draft = $this->bids->draftForCompanyForUpdate($tenderId, $actor->company_id);
                if ($draft === null) {
                    if ($revisionBidId !== null) {
                        return ['status' => 'stale-bid'];
                    }
                    $draft = $this->bids->createDraft([
                        'tender_id' => $tenderId, 'project_id' => $package['project_id'], 'company_id' => $actor->company_id,
                        'registration_id' => $registration->id, 'actor_id' => $actor->id, 'package_business_version' => (int) $package['business_version'],
                    ]);
                }
                if (($revisionBidId === null && $draft['status'] !== 'open') || ($revisionBidId !== null && $draft['status'] !== 'submitted')
                    || (int) $draft['package_business_version'] !== (int) $package['business_version']
                    || $draft['registration_id'] !== $registration->id) {
                    return ['status' => 'already-submitted'];
                }
                if ($revisionBidId === null && $this->bids->financialEnvelopeForDraftForUpdate($draft['id']) !== null) {
                    return ['status' => 'envelope-already-uploaded'];
                }
                $sealed = $this->financialCipher->seal(
                    $plaintext,
                    $tenderId,
                    $package['project_id'],
                    $actor->company_id,
                    $draft['id'],
                    $registration->id,
                );
                $record = $this->bids->recordFinancialDraftEnvelope([
                    'draft_id' => $draft['id'], 'revision_bid_id' => $revisionBidId,
                    'tender_id' => $tenderId, 'project_id' => $package['project_id'],
                    'company_id' => $actor->company_id, 'registration_id' => $registration->id, 'actor_id' => $actor->id, 'command_id' => $commandId,
                    'content_sha256' => $contentSha256, 'ciphertext' => $sealed->ciphertext, 'nonce' => $sealed->nonce, 'authentication_tag' => $sealed->authenticationTag,
                ]);

                return ['status' => 'created', 'record' => $this->financialRecord($draft['id'], $record['id'], $revisionBidId === null ? 'financial' : 'revision_financial')];
            });
        } catch (TenderFinancialEnvelopeKeyUnavailable) {
            return ['status' => 'financial-key-unavailable'];
        }
    }

    /** @return array{draft_id:string,envelope:string,financial_envelope_id:string} */
    private function financialRecord(string $draftId, string $envelopeId, string $envelope = 'financial'): array
    {
        return ['draft_id' => $draftId, 'envelope' => $envelope, 'financial_envelope_id' => $envelopeId];
    }

    private function currentBidDeadline(string $tenderId, ?string $configuredDeadline): ?string
    {
        if (! is_string($configuredDeadline)) {
            return null;
        }
        $extension = DB::table('tender_bid_deadline_versions')->where('tender_package_id', $tenderId)
            ->orderByDesc('business_version')->value('deadline_at');

        return is_string($extension) ? $extension : $configuredDeadline;
    }
}
