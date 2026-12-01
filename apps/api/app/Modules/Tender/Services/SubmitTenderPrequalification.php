<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Models\TenderPrequalificationConfiguration;
use App\Modules\Tender\Repositories\Contracts\TenderPrequalificationRepository;
use App\Support\Json;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use JsonException;

final readonly class SubmitTenderPrequalification
{
    /** @var list<string> */
    private const AUTHORIZED_ROLE_IDS = ['contractor-contracts-manager'];

    private const LEGACY_RESUBMISSION_RULE = 'after_fail_until_deadline';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private FileVersionRepository $fileVersions,
        private TenderPrequalificationRepository $prequalification,
        private TenderEvaluationQueueProjectionCache $queueProjections,
    ) {}

    /** @param list<string> $fileVersionIds
     * @return array<string,mixed>
     */
    public function execute(
        User $user,
        string $tenderId,
        string $commandId,
        int $expectedConcurrencyVersion,
        int $businessVersion,
        array $fileVersionIds,
    ): array {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        $canonicalFileIds = $fileVersionIds;
        sort($canonicalFileIds, SORT_STRING);
        $fingerprint = hash('sha256', json_encode([
            'tender_id' => $tenderId,
            'company_id' => $actor->company_id,
            'expected_concurrency_version' => $expectedConcurrencyVersion,
            'business_version' => $businessVersion,
            'evidence_file_version_ids' => $canonicalFileIds,
        ], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($user, $actor, $tenderId, $commandId, $expectedConcurrencyVersion, $businessVersion, $canonicalFileIds, $fingerprint): array {
            $context = $this->prequalification->submissionContextForUpdate($tenderId, $actor->company_id);
            if ($context === null) {
                return ['status' => 'inaccessible'];
            }
            if ($context['registration_state'] !== 'registered'
                || $context['package_state'] !== 'published'
                || $context['company_id'] !== $actor->company_id
                || $context['owner_company_id'] === $actor->company_id
                || ! $this->currentlyAuthorized($user, $actor->id, $actor->company_id, $tenderId, $context['project_id'])) {
                return ['status' => 'denied'];
            }

            $prior = $this->prequalification->commandForUpdate($commandId);
            if ($prior !== null) {
                if ($prior['tender_package_id'] !== $tenderId || $prior['registration_id'] !== $context['registration_id']
                    || $prior['project_id'] !== $context['project_id'] || $prior['actor_customer_account_id'] !== $actor->id
                    || ! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }

                try {
                    $result = json_decode($prior['result'], true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                if (! is_array($result) || ($result['outcome'] ?? null) !== 'committed' || ! is_string($result['result_id'] ?? null)) {
                    return ['status' => 'retry-conflict'];
                }

                if ($prior['command_type'] === 'late-submit') {
                    $late = $this->prequalification->lateAttemptForCommandForUpdate($commandId);
                    try {
                        $lateFileIds = $late === null ? null : json_decode($late['requested_file_version_ids'], true, 512, JSON_THROW_ON_ERROR);
                    } catch (JsonException) {
                        $lateFileIds = null;
                    }
                    if ($late === null || $late['id'] !== $result['result_id'] || $late['tender_package_id'] !== $tenderId
                        || $late['registration_id'] !== $context['registration_id'] || $late['company_id'] !== $actor->company_id
                        || $late['attempted_by_customer_account_id'] !== $actor->id || $late['command_id'] !== $commandId
                        || ! hash_equals($late['command_fingerprint'], $fingerprint) || ! Json::sameValue($lateFileIds, $canonicalFileIds)
                        || ! is_string($result['event_id'] ?? null)) {
                        return ['status' => 'retry-conflict'];
                    }

                    return ['status' => 'late-replayed', 'result' => $result];
                }
                if ($prior['command_type'] !== 'submit') {
                    return ['status' => 'retry-conflict'];
                }

                $attempt = $this->prequalification->attemptForCommandForUpdate($commandId);
                try {
                    $pins = $attempt === null ? null : json_decode($attempt['evidence_pins'], true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    $pins = null;
                }
                $pinnedFileIds = is_array($pins) ? array_column($pins, 'fileVersionId') : [];
                sort($pinnedFileIds, SORT_STRING);
                if ($attempt === null || $attempt['id'] !== $result['result_id'] || $attempt['tender_package_id'] !== $tenderId
                    || $attempt['registration_id'] !== $context['registration_id'] || $attempt['company_id'] !== $actor->company_id
                    || $attempt['submitted_by_customer_account_id'] !== $actor->id
                    || $attempt['status'] !== 'submitted' || (int) $attempt['package_business_version'] !== $businessVersion
                    || (int) $attempt['registration_business_version'] !== (int) $context['registration_business_version']
                    || $attempt['command_id'] !== $commandId || ! hash_equals($attempt['command_fingerprint'], $fingerprint)
                    || $pinnedFileIds !== $canonicalFileIds || ! is_string($result['event_id'] ?? null)) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }

            if ($businessVersion !== (int) $context['package_business_version']) {
                return ['status' => 'stale-business-version'];
            }
            if ($expectedConcurrencyVersion !== (int) $context['registration_record_version']) {
                return ['status' => 'stale-concurrency-version'];
            }

            $roles = $this->authorizedRoles($user, $actor->id, $actor->company_id, $tenderId, $context['project_id']);
            if ($roles === []) {
                return ['status' => 'denied'];
            }

            $attempts = $this->prequalification->attemptsForRegistrationForUpdate($context['registration_id']);
            $attemptNumber = count($attempts) + 1;
            if ($attemptNumber > 2) {
                return ['status' => 'attempt-limit'];
            }

            $now = now();
            $deadline = $attemptNumber === 1 ? Carbon::parse($context['initial_deadline']) : Carbon::parse($context['resubmission_deadline']);
            if ($attemptNumber === 2) {
                $previousDecision = $attempts[0]['decision'] ?? null;
                $resubmissionRule = $context['resubmission_rule'] ?? self::LEGACY_RESUBMISSION_RULE;
                if ($resubmissionRule !== self::LEGACY_RESUBMISSION_RULE || $previousDecision !== 'Fail') {
                    return ['status' => 'resubmission-not-permitted'];
                }
            }
            $facts = [
                'tender_id' => $tenderId,
                'registration_id' => $context['registration_id'],
                'company_id' => $actor->company_id,
                'project_id' => $context['project_id'],
                'actor_id' => $actor->id,
                'command_id' => $commandId,
                'fingerprint' => $fingerprint,
                'package_business_version' => (int) $context['package_business_version'],
                'registration_business_version' => (int) $context['registration_business_version'],
                'registration_record_version' => (int) $context['registration_record_version'],
                'requirements_version_id' => $context['requirements_version_id'],
                'role_reference' => $roles[0],
                'file_version_ids' => $canonicalFileIds,
            ];

            if ($now->greaterThanOrEqualTo($deadline)) {
                return ['status' => 'late', 'result' => $this->prequalification->recordLateSubmission($facts)];
            }

            $requiredKinds = $this->decodeStringList($context['required_evidence_kinds'] ?? null);
            $formats = $this->decodeFormatMap($context['required_evidence_formats'] ?? null);
            $expiryRequirements = TenderPrequalificationConfiguration::expiryRequirementsFor($requiredKinds ?? [], $context['required_evidence_expiry'] ?? null);
            if ($requiredKinds === null || $formats === null || $expiryRequirements === null) {
                return ['status' => 'source-unavailable'];
            }
            if (count($canonicalFileIds) !== count(array_unique($canonicalFileIds))
                || count($canonicalFileIds) !== count($requiredKinds)
                || array_diff($requiredKinds, array_keys($formats)) !== []) {
                return ['status' => 'evidence-incomplete'];
            }

            $versions = $this->fileVersions->findOriginalTenderPrequalificationVersions(
                $canonicalFileIds,
                $context['project_id'],
                $actor->company_id,
                $tenderId,
                $context['registration_id'],
                (int) $context['registration_business_version'],
            );
            if (count($versions) !== count($canonicalFileIds)) {
                return ['status' => 'evidence-incomplete'];
            }

            $pinsByKind = [];
            foreach ($versions as $version) {
                if ($version->evidenceKind === null || ! in_array($version->evidenceKind, $requiredKinds, true)
                    || isset($pinsByKind[$version->evidenceKind]) || ! isset($formats[$version->evidenceKind])
                    || ! in_array($version->mediaType, $formats[$version->evidenceKind], true)) {
                    return ['status' => 'evidence-incomplete'];
                }
                if ($expiryRequirements[$version->evidenceKind] && $version->expiresAt === null) {
                    return ['status' => 'evidence-expiry-required'];
                }
                if ($version->expiresAt !== null && Carbon::parse($version->expiresAt)->startOfDay()->lessThan($now->copy()->startOfDay())) {
                    return ['status' => 'evidence-expired'];
                }
                $pinsByKind[$version->evidenceKind] = [
                    'evidenceKind' => $version->evidenceKind,
                    'fileVersionId' => $version->id,
                    'mediaType' => $version->mediaType,
                    'expiresAt' => $version->expiresAt,
                    'evidenceRef' => $version->evidenceRef,
                ];
            }
            if (array_diff($requiredKinds, array_keys($pinsByKind)) !== []) {
                return ['status' => 'evidence-incomplete'];
            }
            $pins = array_values($pinsByKind);
            usort($pins, static fn (array $a, array $b): int => strcmp($a['evidenceKind'], $b['evidenceKind']));
            $facts['attempt_number'] = $attemptNumber;

            $result = $this->prequalification->commitSubmission($facts, $pins);
            DB::afterCommit(fn () => $this->queueProjections->invalidateTender($tenderId));

            return ['status' => 'committed', 'result' => $result];
        });
    }

    /** @return list<string> */
    private function authorizedRoles(User $user, string $accountId, string $companyId, string $tenderId, string $projectId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || $actor->id !== $accountId || $actor->company_id !== $companyId
            || ! in_array('Contractor', $actor->company->company_types, true)) {
            return [];
        }

        return array_values(array_intersect(self::AUTHORIZED_ROLE_IDS, $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id,
            'tender.prequalification.submit',
            ScopedGrantScope::tender($projectId, $tenderId),
            AppointmentRequirement::None,
            now(),
            self::AUTHORIZED_ROLE_IDS,
            phase: 'Tender',
            recordState: 'published',
        ))));
    }

    private function currentlyAuthorized(User $user, string $accountId, string $companyId, string $tenderId, string $projectId): bool
    {
        return $this->authorizedRoles($user, $accountId, $companyId, $tenderId, $projectId) !== [];
    }

    /** @return list<string>|null */
    private function decodeStringList(mixed $value): ?array
    {
        try {
            if (is_string($value)) {
                $value = json_decode($value, true, 512, JSON_THROW_ON_ERROR);
            }
        } catch (JsonException) {
            return null;
        }

        return is_array($value) && array_is_list($value)
            && array_reduce($value, static fn (bool $valid, mixed $item): bool => $valid && is_string($item) && $item !== '', true)
            ? $value
            : null;
    }

    /** @return array<string,list<string>>|null */
    private function decodeFormatMap(mixed $value): ?array
    {
        try {
            if (is_string($value)) {
                $value = json_decode($value, true, 512, JSON_THROW_ON_ERROR);
            }
        } catch (JsonException) {
            return null;
        }
        if (! is_array($value) || $value === []) {
            return null;
        }
        foreach ($value as $kind => $formats) {
            if (! is_string($kind) || ! is_array($formats) || ! array_is_list($formats) || $formats === []) {
                return null;
            }
            foreach ($formats as $format) {
                if (! is_string($format) || $format === '') {
                    return null;
                }
            }
        }

        return $value;
    }
}
