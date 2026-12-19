<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class TenderAlternativeOptions
{
    private const EVALUATOR_ROLES = ['owner-technical-evaluator', 'owner-tender-committee-chair', 'owner-tender-committee-member', 'design-project-director'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private UploadScopedEvidenceFileVersion $uploads,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $files,
        private PrivateEvidenceObjectStore $objects,
        private ProjectNotifications $projectNotifications,
    ) {}

    /** @param array{title:string,rationale:string,expected_package_version:int,expected_bid_version:int} $input
     * @return array<string,mixed>
     */
    public function create(User $user, string $tenderId, string $bidId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $bidId, $commandId, $input): array {
            $current = $this->authority->customerAccountFor($user);
            $package = $this->package($tenderId, true);
            if ($current === null || $current->id !== $actor->id || $current->company_id !== $actor->company_id
                || ! in_array('Contractor', $current->company->company_types, true) || $package === null || $package->state !== 'published'
                || (string) $package->owner_company_id === $actor->company_id) {
                return ['status' => 'inaccessible'];
            }
            $scope = ScopedGrantScope::tender((string) $package->project_id, $tenderId);
            $roles = $this->roles($actor->id, 'tender.bid.submit', $scope, AppointmentRequirement::None, ['contractor-estimator']);
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            if (! (bool) $package->alternatives_allowed) {
                return ['status' => 'disabled'];
            }
            $fingerprint = $this->fingerprint(['tender_id' => $tenderId, 'bid_id' => $bidId, 'company_id' => $actor->company_id, 'actor_id' => $actor->id, 'input' => $input]);
            $prior = DB::table('tender_alternatives')->where('command_id', $commandId)->lockForUpdate()->first();
            if ($prior !== null) {
                return hash_equals($prior->command_fingerprint, $fingerprint)
                    ? ['status' => 'replayed', 'data' => $this->projection((string) $prior->id, 'contractor')]
                    : ['status' => 'retry-conflict'];
            }
            if ($this->commandExists($commandId)) {
                return ['status' => 'retry-conflict'];
            }
            $bid = $this->currentBid($tenderId, $bidId, $actor->company_id, true);
            if ($bid === null || (int) $package->business_version !== $input['expected_package_version']
                || (int) $bid->business_version !== $input['expected_bid_version']) {
                return ['status' => 'stale'];
            }
            if (! $this->registeredAndQualified($tenderId, $actor->company_id, (string) $bid->registration_id)
                || $this->deadline($tenderId) === null || now()->greaterThanOrEqualTo($this->deadline($tenderId))) {
                return ['status' => 'window-closed'];
            }
            $id = (string) Str::uuid();
            $at = now();
            DB::table('tender_alternatives')->insert([
                'id' => $id, 'tender_package_id' => $tenderId, 'sealed_bid_id' => $bidId,
                'project_id' => $package->project_id, 'company_id' => $actor->company_id,
                'created_by_customer_account_id' => $actor->id, 'package_business_version' => (int) $package->business_version,
                'bid_business_version' => (int) $bid->business_version, 'title' => trim($input['title']),
                'rationale' => trim($input['rationale']), 'command_id' => $commandId, 'command_fingerprint' => $fingerprint, 'created_at' => $at,
            ]);
            $this->appendEvent($id, 1, 'created', 'draft', null, null, $actor->id, $roles[0], $commandId, $fingerprint, $at);
            $this->audit($actor->id, $actor->company_id, (string) $package->project_id, $tenderId, 'tender.alternative.created', ['alternativeId' => $id, 'alternativeVersion' => 1, 'packageVersion' => (int) $package->business_version, 'bidVersion' => (int) $bid->business_version, 'commandId' => $commandId]);

            return ['status' => 'created', 'data' => $this->projection($id, 'contractor')];
        }, 3);
    }

    /** @return array<string,mixed> */
    public function upload(User $user, string $tenderId, string $bidId, string $alternativeId, string $commandId, UploadedFile $file): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $context = $actor === null ? null : DB::table('tender_alternatives as alternative')
            ->join('tender_packages as package', 'package.id', '=', 'alternative.tender_package_id')
            ->where('alternative.id', $alternativeId)->where('alternative.tender_package_id', $tenderId)
            ->where('alternative.sealed_bid_id', $bidId)->where('alternative.company_id', $actor->company_id)
            ->where('package.state', 'published')->first([
                'alternative.id', 'alternative.company_id', 'alternative.project_id', 'alternative.package_business_version',
                'alternative.bid_business_version', 'package.business_version as current_package_version', 'package.alternatives_allowed',
            ]);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true) || $context === null
            || ! (bool) $context->alternatives_allowed || (int) $context->current_package_version !== (int) $context->package_business_version
            || $this->currentStatus($alternativeId) !== 'draft' || ! $this->beforeDeadline($tenderId)) {
            return ['status' => 'inaccessible'];
        }
        $scope = ScopedGrantScope::tender((string) $context->project_id, $tenderId);
        if ($this->roles($actor->id, 'tender.bid.submit', $scope, AppointmentRequirement::None, ['contractor-estimator']) === []) {
            return ['status' => 'denied'];
        }

        $outcome = $this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $actor->id, uploaderCompanyId: $actor->company_id,
            projectId: (string) $context->project_id, owningRecordType: 'tender.alternative', owningRecordId: $alternativeId,
            businessVersion: 1, stillAuthorized: function (bool $isReplay) use ($user, $actor, $tenderId, $bidId, $alternativeId, $commandId): bool {
                $current = $this->authority->customerAccountFor($user);
                $record = DB::table('tender_alternatives')->where('id', $alternativeId)->where('tender_package_id', $tenderId)
                    ->where('sealed_bid_id', $bidId)->where('company_id', $actor->company_id)->first();
                $package = $this->package($tenderId, false);
                $bid = $this->currentBid($tenderId, $bidId, $actor->company_id, false);
                $already = DB::table('tender_alternative_evidence')->where('alternative_id', $alternativeId)->where('command_id', $commandId)->exists();

                return $current?->id === $actor->id && $current->company_id === $actor->company_id
                    && in_array('Contractor', $current->company->company_types, true) && $record !== null && $package !== null
                    && $package->state === 'published' && (bool) $package->alternatives_allowed
                    && (int) $record->package_business_version === (int) $package->business_version
                    && $bid !== null && (int) $bid->business_version === (int) $record->bid_business_version
                    && $this->registeredAndQualified($tenderId, $actor->company_id, (string) $bid->registration_id)
                    && $this->currentStatus($alternativeId) === 'draft' && $this->beforeDeadline($tenderId)
                    && $this->roles($actor->id, 'tender.bid.submit', ScopedGrantScope::tender((string) $record->project_id, $tenderId), AppointmentRequirement::None, ['contractor-estimator']) !== []
                    && ($isReplay ? $already : true);
            },
            scopeCompanyId: $actor->company_id, evidenceKind: 'tender-alternative-technical', scopeTenderId: $tenderId,
            onCreated: function ($metadata) use ($alternativeId, $actor, $context, $commandId, $tenderId): void {
                DB::table('tender_alternative_evidence')->insert([
                    'id' => (string) Str::uuid(), 'alternative_id' => $alternativeId, 'file_version_id' => $metadata->evidenceRef['fileVersionId'],
                    'uploaded_by_customer_account_id' => $actor->id, 'company_id' => $actor->company_id,
                    'package_business_version' => (int) $context->package_business_version, 'bid_business_version' => (int) $context->bid_business_version,
                    'command_id' => $commandId, 'created_at' => now(),
                ]);
                $this->audit($actor->id, $actor->company_id, (string) $context->project_id, $tenderId, 'tender.alternative.evidence-uploaded', [
                    'alternativeId' => $alternativeId, 'alternativeVersion' => $this->currentVersion($alternativeId),
                    'fileVersionId' => $metadata->evidenceRef['fileVersionId'], 'commandId' => $commandId,
                ]);
            },
            commandContext: ['tenderId' => $tenderId, 'bidId' => $bidId, 'alternativeId' => $alternativeId, 'envelope' => 'technical'],
        ));
        if (! in_array($outcome->status, ['created', 'replayed'], true) || $outcome->record === null) {
            return ['status' => $outcome->status];
        }

        return ['status' => $outcome->status, 'data' => [
            'status' => 'draft', 'business_version' => $this->currentVersion($alternativeId),
            'file_version_id' => $outcome->record['file_version_id'],
        ]];
    }

    /** @return array<string,mixed> */
    public function submit(User $user, string $tenderId, string $bidId, string $alternativeId, string $commandId, int $expectedVersion): array
    {
        return $this->transition($user, $tenderId, $bidId, $alternativeId, $commandId, 'submit', $expectedVersion, null, null);
    }

    /**
     * Owner request 19 Dec 2026: the estimator removes a draft. History is immutable, so this records a "deleted"
     * event and the draft leaves every list; a submitted alternative stays.
     *
     * @return array<string,mixed>
     */
    public function delete(User $user, string $tenderId, string $bidId, string $alternativeId, string $commandId, int $expectedVersion): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($actor, $tenderId, $bidId, $alternativeId, $commandId, $expectedVersion): array {
            $package = $this->package($tenderId, true);
            $alternative = DB::table('tender_alternatives')->where('id', $alternativeId)->where('tender_package_id', $tenderId)
                ->where('sealed_bid_id', $bidId)->where('company_id', $actor->company_id)->lockForUpdate()->first();
            if ($package === null || $package->state !== 'published' || $alternative === null) {
                return ['status' => 'inaccessible'];
            }
            $scope = ScopedGrantScope::tender((string) $package->project_id, $tenderId);
            $roles = $this->roles($actor->id, 'tender.bid.submit', $scope, AppointmentRequirement::None, ['contractor-estimator']);
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $fingerprint = $this->fingerprint(['alternative_id' => $alternativeId, 'actor_id' => $actor->id, 'action' => 'delete', 'expected_version' => $expectedVersion]);
            $result = ['alternative_id' => $alternativeId, 'status' => 'deleted', 'business_version' => $expectedVersion + 1];
            $prior = DB::table('tender_alternative_events')->where('command_id', $commandId)->first();
            if ($prior !== null) {
                return hash_equals($prior->command_fingerprint, $fingerprint) ? ['status' => 'replayed', 'data' => $result] : ['status' => 'retry-conflict'];
            }
            if ($this->commandExists($commandId)) {
                return ['status' => 'retry-conflict'];
            }
            $version = (int) (DB::table('tender_alternative_events')->where('alternative_id', $alternativeId)->max('alternative_version') ?? 1);
            if ($this->currentStatus($alternativeId) !== 'draft' || $version !== $expectedVersion) {
                return ['status' => 'stale'];
            }
            if (! $this->beforeDeadline($tenderId)) {
                return ['status' => 'window-closed'];
            }
            $this->appendEvent($alternativeId, $version + 1, 'deleted', 'deleted', null, null, $actor->id, $roles[0], $commandId, $fingerprint, now());
            $this->audit($actor->id, $actor->company_id, (string) $package->project_id, $tenderId, 'tender.alternative.deleted', ['alternativeId' => $alternativeId, 'alternativeVersion' => $version + 1, 'commandId' => $commandId]);

            return ['status' => 'accepted', 'data' => $result];
        }, 3);
    }

    /** @return array<string,mixed> */
    public function refer(User $user, string $tenderId, string $bidId, string $alternativeId, string $commandId, int $expectedVersion, int $expectedConfigurationVersion): array
    {
        return $this->transition($user, $tenderId, $bidId, $alternativeId, $commandId, 'refer', $expectedVersion, $expectedConfigurationVersion, null);
    }

    /** @return array<string,mixed> */
    public function assess(User $user, string $tenderId, string $bidId, string $alternativeId, string $commandId, int $expectedVersion, string $decision, string $reason): array
    {
        return $this->transition($user, $tenderId, $bidId, $alternativeId, $commandId, 'assess', $expectedVersion, null, ['decision' => $decision, 'reason' => $reason]);
    }

    /** @return array<string,mixed> */
    public function decide(User $user, string $tenderId, string $bidId, string $alternativeId, string $commandId, int $expectedVersion, int $expectedConfigurationVersion, string $decision, string $reason): array
    {
        return $this->transition($user, $tenderId, $bidId, $alternativeId, $commandId, 'decide', $expectedVersion, $expectedConfigurationVersion, ['decision' => $decision, 'reason' => $reason]);
    }

    /** @return array<string,mixed> */
    public function list(User $user, string $tenderId, string $bidId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $package = $this->package($tenderId, false);
        $bid = $actor === null ? null : $this->currentBid($tenderId, $bidId, null, false);
        if ($actor === null || $package === null || $bid === null || $package->state !== 'published'
            || ! $this->registeredAndQualified($tenderId, (string) $bid->company_id, (string) $bid->registration_id)) {
            return ['status' => 'inaccessible'];
        }
        $scope = ScopedGrantScope::tender((string) $package->project_id, $tenderId);
        if (in_array('Contractor', $actor->company->company_types, true) && (string) $bid->company_id === $actor->company_id
            && $this->roles($actor->id, 'tender.bid.submit', $scope, AppointmentRequirement::None, ['contractor-estimator']) !== []) {
            $role = 'contractor';
            $configuration = null;
        } else {
            $configuration = $this->currentConfiguration($tenderId, (int) $package->business_version);
            $member = $configuration !== null && DB::table('tender_evaluation_committee_members')->where('configuration_id', $configuration->id)->where('customer_account_id', $actor->id)->exists();
            $committee = $member && $this->roles($actor->id, 'tender.evaluation.score', $scope, AppointmentRequirement::None, self::EVALUATOR_ROLES) !== [];
            $director = in_array('Consultant', $actor->company->company_types, true)
                && $this->roles($actor->id, 'tender.evaluation.score', $scope, AppointmentRequirement::Design, ['design-project-director']) !== [];
            if (! $committee && ! $director) {
                return ['status' => 'inaccessible'];
            }
            $role = $director ? 'project-director' : 'committee-member';
            if (! $director && ! $this->hasReferralForCurrentConfiguration($bidId, $configuration->id)) {
                return ['status' => 'ready', 'data' => ['tender_id' => $tenderId, 'package_version' => (int) $package->business_version, 'bid_id' => $bidId, 'bid_version' => (int) $bid->business_version, 'alternatives' => []]];
            }
        }
        $rows = DB::table('tender_alternatives')->where('tender_package_id', $tenderId)->where('sealed_bid_id', $bidId)
            ->where('package_business_version', (int) $package->business_version)->where('bid_business_version', (int) $bid->business_version)
            ->orderBy('created_at')->orderBy('id')->get(['id'])
            ->reject(fn (object $row): bool => $this->currentStatus((string) $row->id) === 'deleted')->values();
        $alternatives = $rows->map(function (object $row) use ($role, $actor, $configuration): array {
            $alternative = $this->projection((string) $row->id, $role);
            $status = $alternative['status'];
            $referralMatches = $configuration !== null && $this->referralMatches((string) $row->id, $configuration);
            $assessmentCount = $configuration === null ? 0 : DB::table('tender_alternative_assessments')->where('alternative_id', $row->id)->where('configuration_id', $configuration->id)->count();
            $alreadyAssessed = $configuration !== null && DB::table('tender_alternative_assessments')->where('alternative_id', $row->id)
                ->where('configuration_id', $configuration->id)->where('assessor_customer_account_id', $actor->id)->exists();
            $alternative['permissions'] = [
                'can_refer' => $role === 'project-director' && in_array($status, ['submitted', 'review_requested'], true) && ! $referralMatches,
                'can_assess' => $role === 'committee-member' && $status === 'review_requested' && $referralMatches && ! $alreadyAssessed,
                'can_decide' => $role === 'committee-member' && $status === 'review_requested' && $referralMatches
                    && (string) $configuration->alternative_decision_authority_account_id === (string) $actor->id
                    && DB::table('tender_evaluation_committee_members')->where('configuration_id', $configuration->id)->where('customer_account_id', $actor->id)->exists()
                    && $configuration->alternative_minimum_assessments !== null && $assessmentCount >= (int) $configuration->alternative_minimum_assessments,
            ];

            return $alternative;
        })->all();
        if ($role === 'committee-member') {
            $currentConfigurationVersion = (int) ($configuration->business_version ?? 0);
            $alternatives = array_values(array_filter($alternatives, static fn (array $row): bool => $row['referral'] !== null && $row['referral']['configuration_version'] === $currentConfigurationVersion));
        } elseif ($role === 'project-director') {
            $alternatives = array_values(array_filter($alternatives, static fn (array $row): bool => $row['status'] !== 'draft'));
        }

        return ['status' => 'ready', 'data' => [
            'tender_id' => $tenderId, 'package_version' => (int) $package->business_version,
            'bid_id' => $bidId, 'bid_version' => (int) $bid->business_version, 'alternatives' => $alternatives,
        ]];
    }

    /** @return array<string,mixed> */
    public function download(User $user, string $tenderId, string $bidId, string $alternativeId, string $fileVersionId, bool $headOnly = false): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $alternative = DB::table('tender_alternatives')->where('id', $alternativeId)->where('tender_package_id', $tenderId)
            ->where('sealed_bid_id', $bidId)->first();
        $package = $this->package($tenderId, false);
        $currentBid = $alternative === null ? null : $this->currentBid($tenderId, $bidId, (string) $alternative->company_id, false);
        if ($actor === null || $alternative === null || $package === null || (int) $alternative->package_business_version !== (int) $package->business_version
            || $currentBid === null || (int) $currentBid->business_version !== (int) $alternative->bid_business_version
            || ! $this->registeredAndQualified($tenderId, (string) $alternative->company_id, (string) $currentBid->registration_id)
            || ! DB::table('tender_alternative_evidence')->where('alternative_id', $alternativeId)->where('file_version_id', $fileVersionId)->exists()
            || ! $this->canReadAlternative($actor->id, $actor->company_id, $actor->company->company_types, $alternative, $package)) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->versions->findOriginalVersionForExactTenderOwner($fileVersionId, (string) $alternative->project_id, (string) $alternative->company_id, $tenderId, 'tender.alternative', $alternativeId, 1, 'tender-alternative-technical');
        $file = $metadata === null ? null : $this->files->findOriginal($fileVersionId, (string) $alternative->project_id);
        $stream = $file === null ? false : $this->objects->open($file['object_version_id'], $file['checksum_sha256']);
        $expectedBytes = PrivateEvidenceStreamCompletion::expectedBytes($stream);
        if (! is_resource($stream) || $expectedBytes === null) {
            if (is_resource($stream)) {
                fclose($stream);
            }

            return ['status' => 'unavailable'];
        }
        $context = ['project_id' => (string) $alternative->project_id, 'tender_package_id' => $tenderId, 'package_business_version' => (int) $package->business_version, 'actor_user_id' => $user->id, 'actor_customer_account_id' => $actor->id, 'company_id' => $actor->company_id];
        $deliveryId = (string) Str::uuid();
        if (! $headOnly) {
            $this->files->recordStarted($deliveryId, $fileVersionId, $context);
        }

        return ['status' => 'ready', 'delivery' => ['delivery_id' => $deliveryId, 'file_version_id' => $fileVersionId, 'filename' => $file['filename'], 'stream' => $stream, 'context' => $context, 'head_only' => $headOnly]];
    }

    /** @param array{context:array<string,mixed>,delivery_id:string,file_version_id:string} $delivery */
    public function completed(array $delivery, int $bytes): void
    {
        $this->files->recordCompleted($delivery['delivery_id'], $delivery['file_version_id'], $delivery['context'], $bytes);
    }

    /** @param array<string,mixed>|null $facts
     * @return array<string,mixed>
     */
    private function transition(User $user, string $tenderId, string $bidId, string $alternativeId, string $commandId, string $type, int $expectedVersion, ?int $expectedConfigurationVersion, ?array $facts): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $bidId, $alternativeId, $commandId, $type, $expectedVersion, $expectedConfigurationVersion, $facts): array {
            $currentActor = $this->authority->customerAccountFor($user);
            $package = $this->package($tenderId, true);
            $alternative = DB::table('tender_alternatives')->where('id', $alternativeId)->where('tender_package_id', $tenderId)->where('sealed_bid_id', $bidId)->lockForUpdate()->first();
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id || $package === null || $alternative === null || $package->state !== 'published'
                || ! (bool) $package->alternatives_allowed || (int) $alternative->package_business_version !== (int) $package->business_version) {
                return ['status' => 'inaccessible'];
            }
            $currentBid = $this->currentBid($tenderId, $bidId, (string) $alternative->company_id, true);
            if ($currentBid === null || (int) $currentBid->business_version !== (int) $alternative->bid_business_version
                || (int) $currentBid->package_business_version !== (int) $alternative->package_business_version
                || ! $this->registeredAndQualified($tenderId, (string) $alternative->company_id, (string) $currentBid->registration_id)) {
                return ['status' => 'stale'];
            }
            $scope = ScopedGrantScope::tender((string) $package->project_id, $tenderId);
            $role = null;
            $configuration = null;
            $status = $this->currentStatus($alternativeId);
            $version = $this->currentVersion($alternativeId);
            if ($type === 'submit') {
                if (! in_array('Contractor', $actor->company->company_types, true) || $actor->company_id !== (string) $alternative->company_id
                    || $this->roles($actor->id, 'tender.bid.submit', $scope, AppointmentRequirement::None, ['contractor-estimator']) === []) {
                    return ['status' => 'denied'];
                }
                $role = 'contractor-estimator';
            } else {
                $configuration = $this->currentConfiguration($tenderId, (int) $package->business_version);
                if ($configuration === null) {
                    return ['status' => 'configuration-unavailable'];
                }
                if ($type === 'refer') {
                    $roles = $this->roles($actor->id, 'tender.evaluation.score', $scope, AppointmentRequirement::Design, ['design-project-director']);
                    if (! in_array('Consultant', $actor->company->company_types, true) || $roles === []) {
                        return ['status' => 'denied'];
                    }
                    $role = $roles[0];
                } elseif ($type === 'assess') {
                    $member = DB::table('tender_evaluation_committee_members')->where('configuration_id', $configuration->id)->where('customer_account_id', $actor->id)->exists();
                    $roles = $member ? $this->roles($actor->id, 'tender.evaluation.score', $scope, AppointmentRequirement::None, self::EVALUATOR_ROLES) : [];
                    if ($roles === []) {
                        return ['status' => 'denied'];
                    }
                    $role = $roles[0];
                } else {
                    $authorityIsCurrentMember = DB::table('tender_evaluation_committee_members')->where('configuration_id', $configuration->id)->where('customer_account_id', $actor->id)->exists();
                    $roles = $actor->id === $configuration->alternative_decision_authority_account_id && $authorityIsCurrentMember
                        ? $this->roles($actor->id, 'tender.evaluation.score', $scope, AppointmentRequirement::None, self::EVALUATOR_ROLES) : [];
                    if ($roles === []) {
                        return ['status' => 'denied'];
                    }
                    $role = $roles[0];
                }
            }
            $fingerprint = $this->fingerprint(['tender_id' => $tenderId, 'bid_id' => $bidId, 'alternative_id' => $alternativeId, 'actor_id' => $actor->id, 'action' => $type, 'expected_version' => $expectedVersion, 'expected_configuration_version' => $expectedConfigurationVersion, 'facts' => $facts]);
            $prior = $this->eventForCommand($commandId);
            if ($prior !== null) {
                return hash_equals($prior->command_fingerprint, $fingerprint)
                    ? ['status' => 'replayed', 'data' => $this->projectionForCommandActor($alternativeId, $type, $actor->id, $configuration)]
                    : ['status' => 'retry-conflict'];
            }
            if ($this->commandExists($commandId)) {
                return ['status' => 'retry-conflict'];
            }
            if ($version !== $expectedVersion) {
                return ['status' => 'stale'];
            }
            if ($type === 'submit' && ($status !== 'draft' || ! $this->beforeDeadline($tenderId))) {
                return ['status' => 'stale'];
            }
            if ($type === 'submit' && ((int) $alternative->bid_business_version !== $this->currentBidVersionNumber($tenderId, $bidId, (string) $alternative->company_id)
                || ! DB::table('tender_alternative_evidence')->where('alternative_id', $alternativeId)->exists())) {
                return ['status' => 'blocked'];
            }
            if ($type === 'refer' && (! in_array($status, ['submitted', 'review_requested'], true)
                || (int) $configuration->business_version !== $expectedConfigurationVersion
                || ($status === 'review_requested' && $this->referralMatches($alternativeId, $configuration)))) {
                return ['status' => 'stale'];
            }
            if ($type === 'assess' && ($status !== 'review_requested' || ! $this->referralMatches($alternativeId, $configuration))) {
                return ['status' => 'stale'];
            }
            if ($type === 'assess' && DB::table('tender_alternative_assessments')->where('alternative_id', $alternativeId)
                ->where('configuration_id', $configuration->id)->where('assessor_customer_account_id', $actor->id)->exists()) {
                return ['status' => 'already-assessed'];
            }
            if ($type === 'decide') {
                $count = DB::table('tender_alternative_assessments')->where('alternative_id', $alternativeId)->where('configuration_id', $configuration->id)->count();
                if ($status !== 'review_requested' || (int) $configuration->business_version !== $expectedConfigurationVersion
                    || ! $this->referralMatches($alternativeId, $configuration) || $configuration->alternative_minimum_assessments === null
                    || $configuration->alternative_decision_authority_account_id === null || $count < (int) $configuration->alternative_minimum_assessments) {
                    return ['status' => 'decision-not-configured'];
                }
            }
            $at = now();
            $nextVersion = $version + 1;
            if ($type === 'assess') {
                DB::table('tender_alternative_assessments')->insert([
                    'id' => (string) Str::uuid(), 'alternative_id' => $alternativeId, 'configuration_id' => $configuration->id,
                    'company_id' => $alternative->company_id,
                    'assessor_customer_account_id' => $actor->id, 'assessor_role_reference' => $role,
                    'package_business_version' => (int) $alternative->package_business_version, 'bid_business_version' => (int) $alternative->bid_business_version,
                    'configuration_business_version' => (int) $configuration->business_version, 'assessment_version' => DB::table('tender_alternative_assessments')->where('alternative_id', $alternativeId)->count() + 1,
                    'alternative_version' => $nextVersion, 'decision' => $facts['decision'], 'reason' => trim($facts['reason']),
                    'command_id' => $commandId, 'command_fingerprint' => $fingerprint, 'created_at' => $at,
                ]);
            }
            if ($type === 'decide') {
                DB::table('tender_alternative_decisions')->insert([
                    'id' => (string) Str::uuid(), 'alternative_id' => $alternativeId, 'configuration_id' => $configuration->id,
                    'company_id' => $alternative->company_id,
                    'decided_by_customer_account_id' => $actor->id, 'decider_role_reference' => $role,
                    'package_business_version' => (int) $alternative->package_business_version, 'bid_business_version' => (int) $alternative->bid_business_version,
                    'configuration_business_version' => (int) $configuration->business_version, 'alternative_version' => $nextVersion,
                    'decision' => $facts['decision'], 'reason' => trim($facts['reason']), 'command_id' => $commandId,
                    'command_fingerprint' => $fingerprint, 'created_at' => $at,
                ]);
            }
            $eventType = ['submit' => 'submitted', 'refer' => 'committee-review-requested', 'assess' => 'assessment-recorded', 'decide' => 'decision-recorded'][$type];
            $newStatus = $type === 'submit' ? 'submitted' : ($type === 'refer' ? 'review_requested' : ($type === 'decide' ? 'decided' : $status));
            $this->appendEvent($alternativeId, $nextVersion, $eventType, $newStatus, $configuration?->id, $configuration === null ? null : (int) $configuration->business_version, $actor->id, $role, $commandId, $fingerprint, $at);
            $eventId = $this->audit($actor->id, $actor->company_id, (string) $package->project_id, $tenderId, 'tender.alternative.'.$eventType, [
                'alternativeId' => $alternativeId, 'alternativeVersion' => $nextVersion,
                'configurationVersion' => $configuration === null ? null : (int) $configuration->business_version,
                'commandId' => $commandId, ...($type === 'decide' ? ['decision' => $facts['decision']] : []),
            ]);
            if ($type === 'decide') {
                $representativeAccountId = DB::table('tender_registrations')->where('id', $currentBid->registration_id)
                    ->where('tender_package_id', $tenderId)->where('company_id', $alternative->company_id)
                    ->where('state', 'registered')->value('representative_customer_account_id');
                if (is_string($representativeAccountId)) {
                    $this->projectNotifications->recordIfCurrent(
                        $eventId,
                        (string) $package->project_id,
                        $representativeAccountId,
                        TenderAlternativeDecisionNoticeResolver::SOURCE_TYPE,
                        $alternativeId,
                        $nextVersion,
                    );
                }
            }

            return ['status' => 'accepted', 'data' => $this->projectionForCommandActor($alternativeId, $type, $actor->id, $configuration)];
        }, 3);
    }

    /** @return array<string,mixed> */
    private function projection(string $alternativeId, string $role): array
    {
        $alternative = DB::table('tender_alternatives')->where('id', $alternativeId)->first();
        $latest = DB::table('tender_alternative_events')->where('alternative_id', $alternativeId)->orderByDesc('alternative_version')->first();
        $referral = DB::table('tender_alternative_events')->where('alternative_id', $alternativeId)->where('event_type', 'committee-review-requested')->orderByDesc('alternative_version')->first();
        $evidence = DB::table('tender_alternative_evidence')->where('alternative_id', $alternativeId)->orderBy('created_at')->orderBy('id')->get(['file_version_id']);
        $assessments = DB::table('tender_alternative_assessments')->where('alternative_id', $alternativeId)->orderBy('assessment_version')->get();
        $decision = DB::table('tender_alternative_decisions')->where('alternative_id', $alternativeId)->first();

        return [
            'alternative_id' => (string) $alternative->id, 'title' => $alternative->title, 'rationale' => $alternative->rationale,
            'status' => (string) ($latest->status ?? 'draft'), 'business_version' => (int) ($latest->alternative_version ?? 1),
            'package_version' => (int) $alternative->package_business_version, 'bid_version' => (int) $alternative->bid_business_version,
            'evidence' => $evidence->map(static fn (object $row): array => ['file_version_id' => (string) $row->file_version_id, 'content_url' => '/api/v1/tenders/'.$alternative->tender_package_id.'/bids/'.$alternative->sealed_bid_id.'/alternatives/'.$alternative->id.'/evidence/'.$row->file_version_id.'/content'])->all(),
            'referral' => $referral === null ? null : ['configuration_version' => (int) $referral->configuration_business_version, 'requested_at' => $referral->created_at],
            'assessments' => $assessments->map(static fn (object $row): array => ['assessment_version' => (int) $row->assessment_version, 'assessor_role' => (string) $row->assessor_role_reference, 'decision' => (string) $row->decision, 'reason' => (string) $row->reason, 'recorded_at' => $row->created_at])->all(),
            'decision' => $decision === null ? null : ['decision' => (string) $decision->decision, 'reason' => (string) $decision->reason, 'decided_at' => $decision->created_at, 'eligible_for_future_recommendation' => $decision->decision === 'admissible'],
            'permissions' => ['can_refer' => false, 'can_assess' => false, 'can_decide' => false],
        ];
    }

    /** @return array<string,mixed> */
    private function projectionForCommandActor(string $alternativeId, string $type, string $accountId, ?object $configuration): array
    {
        $role = match ($type) {
            'refer' => 'project-director',
            'assess', 'decide' => 'committee-member',
            default => 'contractor',
        };
        $projection = $this->projection($alternativeId, $role);
        $status = $projection['status'];
        $referralMatches = $configuration !== null && $this->referralMatches($alternativeId, $configuration);
        $assessmentCount = $configuration === null ? 0 : DB::table('tender_alternative_assessments')->where('alternative_id', $alternativeId)->where('configuration_id', $configuration->id)->count();
        $alreadyAssessed = $configuration !== null && DB::table('tender_alternative_assessments')->where('alternative_id', $alternativeId)
            ->where('configuration_id', $configuration->id)->where('assessor_customer_account_id', $accountId)->exists();
        $isCurrentMember = $configuration !== null && DB::table('tender_evaluation_committee_members')->where('configuration_id', $configuration->id)->where('customer_account_id', $accountId)->exists();
        $projection['permissions'] = [
            'can_refer' => $role === 'project-director' && in_array($status, ['submitted', 'review_requested'], true) && ! $referralMatches,
            'can_assess' => $role === 'committee-member' && $isCurrentMember && $status === 'review_requested' && $referralMatches && ! $alreadyAssessed,
            'can_decide' => $role === 'committee-member' && $isCurrentMember && $status === 'review_requested' && $referralMatches
                && (string) $configuration->alternative_decision_authority_account_id === $accountId
                && $configuration->alternative_minimum_assessments !== null && $assessmentCount >= (int) $configuration->alternative_minimum_assessments,
        ];

        return $projection;
    }

    private function package(string $tenderId, bool $lock): ?object
    {
        $query = DB::table('tender_packages')->where('id', $tenderId);
        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->first(['id', 'project_id', 'owner_company_id', 'state', 'business_version', 'alternatives_allowed']);
    }

    private function currentBid(string $tenderId, string $bidId, ?string $companyId, bool $lock): ?object
    {
        $query = DB::table('tender_sealed_bids as bid')->join('tender_registrations as registration', 'registration.id', '=', 'bid.registration_id')
            ->leftJoin('tender_bid_revision_heads as head', 'head.base_bid_id', '=', 'bid.id')
            ->where('bid.tender_package_id', $tenderId)->where('bid.id', $bidId)->where('registration.state', 'registered');
        if ($companyId !== null) {
            $query->where('bid.company_id', $companyId);
        }
        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->first(['bid.id', 'bid.company_id', 'bid.registration_id', 'bid.package_business_version', 'bid.business_version as base_business_version', DB::raw('COALESCE(head.current_business_version, bid.business_version) as business_version')]);
    }

    private function registeredAndQualified(string $tenderId, string $companyId, string $registrationId): bool
    {
        return DB::table('tender_registrations')->where('id', $registrationId)->where('tender_package_id', $tenderId)->where('company_id', $companyId)->where('state', 'registered')->exists()
            && DB::table('tender_prequalification_attempts as attempt')->join('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')
                ->where('attempt.registration_id', $registrationId)->where('attempt.status', 'submitted')->where('decision.decision', 'Pass')
                ->whereNotExists(static fn ($q) => $q->selectRaw('1')->from('tender_prequalification_attempts as later')->whereColumn('later.registration_id', 'attempt.registration_id')->whereColumn('later.attempt_number', '>', 'attempt.attempt_number'))->exists();
    }

    private function currentBidVersionNumber(string $tenderId, string $bidId, string $companyId): int
    {
        return (int) (DB::table('tender_sealed_bids as bid')->leftJoin('tender_bid_revision_heads as head', 'head.base_bid_id', '=', 'bid.id')
            ->where('bid.id', $bidId)->where('bid.tender_package_id', $tenderId)->where('bid.company_id', $companyId)
            ->selectRaw('COALESCE(head.current_business_version, bid.business_version) as current_business_version')
            ->value('current_business_version') ?? 0);
    }

    private function deadline(string $tenderId): ?string
    {
        $extended = DB::table('tender_bid_deadline_versions')->where('tender_package_id', $tenderId)->orderByDesc('business_version')->value('deadline_at');

        return is_string($extended) ? $extended : DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->value('bid_deadline');
    }

    private function beforeDeadline(string $tenderId): bool
    {
        $deadline = $this->deadline($tenderId);

        return is_string($deadline) && now()->lessThan($deadline);
    }

    private function currentConfiguration(string $tenderId, int $packageVersion): ?object
    {
        return DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)->where('package_business_version', $packageVersion)->orderByDesc('business_version')->first();
    }

    private function currentStatus(string $alternativeId): string
    {
        return (string) (DB::table('tender_alternative_events')->where('alternative_id', $alternativeId)->orderByDesc('alternative_version')->value('status') ?? 'draft');
    }

    private function currentVersion(string $alternativeId): int
    {
        return (int) (DB::table('tender_alternative_events')->where('alternative_id', $alternativeId)->max('alternative_version') ?? 1);
    }

    private function hasReferralForCurrentConfiguration(string $bidId, ?string $configurationId): bool
    {
        return $configurationId !== null && DB::table('tender_alternative_events as event')->join('tender_alternatives as alternative', 'alternative.id', '=', 'event.alternative_id')
            ->where('alternative.sealed_bid_id', $bidId)->where('event.event_type', 'committee-review-requested')->where('event.configuration_id', $configurationId)->exists();
    }

    private function referralMatches(string $alternativeId, object $configuration): bool
    {
        return DB::table('tender_alternative_events')->where('alternative_id', $alternativeId)->where('event_type', 'committee-review-requested')
            ->where('configuration_id', $configuration->id)->where('configuration_business_version', (int) $configuration->business_version)->exists();
    }

    /** @param list<string> $companyTypes */
    private function canReadAlternative(string $accountId, string $companyId, array $companyTypes, object $alternative, object $package): bool
    {
        $scope = ScopedGrantScope::tender((string) $package->project_id, (string) $package->id);
        if ($companyId === (string) $alternative->company_id && in_array('Contractor', $companyTypes, true)) {
            return $this->roles($accountId, 'tender.bid.submit', $scope, AppointmentRequirement::None, ['contractor-estimator']) !== [];
        }
        $configuration = $this->currentConfiguration((string) $package->id, (int) $package->business_version);
        $committee = $configuration !== null && DB::table('tender_evaluation_committee_members')->where('configuration_id', $configuration->id)->where('customer_account_id', $accountId)->exists()
            && $this->roles($accountId, 'tender.evaluation.score', $scope, AppointmentRequirement::None, self::EVALUATOR_ROLES) !== [];
        $director = in_array('Consultant', $companyTypes, true) && $this->roles($accountId, 'tender.evaluation.score', $scope, AppointmentRequirement::Design, ['design-project-director']) !== [];
        if ($director) {
            return $this->currentStatus((string) $alternative->id) !== 'draft';
        }

        return $committee && $this->referralMatches($alternative->id, $configuration);
    }

    /**
     * @param  list<string>  $roles
     * @return list<string>
     */
    private function roles(string $accountId, string $permission, ScopedGrantScope $scope, AppointmentRequirement $appointment, array $roles): array
    {
        return $this->access->authorizedRoleIds(new ScopedAccessRequest($accountId, $permission, $scope, $appointment, now(), $roles, phase: 'Tender', recordState: 'published'));
    }

    private function appendEvent(string $alternativeId, int $version, string $eventType, string $status, ?string $configurationId, ?int $configurationVersion, string $actorId, string $role, string $commandId, string $fingerprint, mixed $at): void
    {
        $alternative = DB::table('tender_alternatives')->where('id', $alternativeId)->first(['company_id', 'package_business_version', 'bid_business_version']);
        DB::table('tender_alternative_events')->insert([
            'id' => (string) Str::uuid(), 'alternative_id' => $alternativeId, 'alternative_version' => $version,
            'event_type' => $eventType, 'status' => $status, 'configuration_id' => $configurationId,
            'company_id' => $alternative->company_id, 'package_business_version' => (int) $alternative->package_business_version,
            'bid_business_version' => (int) $alternative->bid_business_version,
            'configuration_business_version' => $configurationVersion, 'actor_customer_account_id' => $actorId,
            'actor_role_reference' => $role, 'command_id' => $commandId, 'command_fingerprint' => $fingerprint, 'created_at' => $at,
        ]);
    }

    private function eventForCommand(string $commandId): ?object
    {
        return DB::table('tender_alternative_events')->where('command_id', $commandId)->first(['command_fingerprint']);
    }

    private function commandExists(string $commandId): bool
    {
        return DB::table('tender_alternatives')->where('command_id', $commandId)->exists()
            || DB::table('tender_alternative_evidence')->where('command_id', $commandId)->exists()
            || DB::table('tender_alternative_events')->where('command_id', $commandId)->exists()
            || DB::table('tender_alternative_assessments')->where('command_id', $commandId)->exists()
            || DB::table('tender_alternative_decisions')->where('command_id', $commandId)->exists();
    }

    /** @param array<string, mixed> $data */
    private function fingerprint(array $data): string
    {
        return hash('sha256', json_encode($data, JSON_THROW_ON_ERROR));
    }

    /** @param array<string,mixed> $metadata */
    private function audit(string $actorId, string $companyId, string $projectId, string $tenderId, string $action, array $metadata): string
    {
        $at = now();
        DB::table('tender_package_audits')->insert(['id' => (string) Str::uuid(), 'action' => $action, 'actor_customer_account_id' => $actorId, 'company_id' => $companyId, 'project_id' => $projectId, 'tender_package_id' => $tenderId, 'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
        $eventId = (string) Str::uuid();
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'tender', 'version' => '1.0.0'], 'source' => ['recordType' => 'tender.alternative', 'recordId' => $metadata['alternativeId'], 'businessVersion' => $metadata['alternativeVersion'] ?? 1], 'scope' => ['projectId' => $projectId, 'companyId' => $companyId, 'tenderId' => $tenderId], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId], 'correlationId' => (string) Str::uuid(), 'causationId' => $metadata['commandId'] ?? (string) Str::uuid(), 'payload' => ['kind' => 'workflow-transition', 'transition' => $action, 'result' => $metadata]];
        DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => $event['eventType'], 'schema_version' => 2, 'aggregate_type' => 'tender.alternative', 'aggregate_id' => $metadata['alternativeId'], 'scope_company_id' => $companyId, 'scope_project_id' => $projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);

        return $eventId;
    }
}
