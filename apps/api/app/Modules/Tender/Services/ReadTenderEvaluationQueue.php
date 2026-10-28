<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderPrequalificationRepository;
use JsonException;

final readonly class ReadTenderEvaluationQueue
{
    /** @var list<string> */
    private const AUTHORIZED_ROLE_IDS = ['owner-technical-evaluator'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ScopedAccessGrantRepository $grants,
        private TenderPrequalificationRepository $prequalification,
        private FileVersionRepository $fileVersions,
        private TenderEvaluationQueueProjectionCache $queueProjections,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        $context = $this->prequalification->evaluationContext($tenderId, $actor->company_id);
        if ($context === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->authorized($user, $actor->id, $actor->company_id, $tenderId, $context['project_id'])) {
            return ['status' => 'denied'];
        }

        $criteria = null;
        if (is_string($context['work_field_id'] ?? null)) {
            $standard = $this->prequalification->activeCriteriaStandardForEvaluation($context['project_id'], $context['work_field_id']);
            if ($standard !== null) {
                try {
                    $document = is_string($standard['standard_document'])
                        ? json_decode($standard['standard_document'], true, 512, JSON_THROW_ON_ERROR)
                        : $standard['standard_document'];
                } catch (JsonException) {
                    return ['status' => 'unavailable'];
                }
                if (! is_array($document) || array_is_list($document)) {
                    return ['status' => 'unavailable'];
                }
                $criteria = [
                    'id' => $standard['id'],
                    'version' => (int) $standard['version'],
                    'document' => $document,
                ];
            }
        }

        $activeGrants = $this->grants->activeForCustomerAccountAt($actor->id, now());
        $grantFacts = $activeGrants->map(static fn ($grant): array => [
            'id' => $grant->id,
            'grantVersion' => (int) $grant->grant_version,
            'recordVersion' => (int) $grant->record_version,
            'companyId' => $grant->company_id,
            'scope' => [$grant->scope_kind, $grant->scope_company_id, $grant->scope_project_id, $grant->scope_tender_id, $grant->scope_contract_id],
            'roleId' => $grant->role_id,
            'permissionIds' => $grant->permission_ids,
            'context' => $grant->context,
            'restrictions' => $grant->restrictions,
            'effectiveFrom' => $grant->effective_from,
            'effectiveUntil' => $grant->effective_until,
        ])->sortBy('id')->values()->all();
        $grantFingerprint = hash('sha256', json_encode($grantFacts, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
        $candidateIds = $this->queueProjections->get(
            $actor->id,
            $actor->company_id,
            $context['project_id'],
            $tenderId,
            (int) $context['package_business_version'],
            $grantFingerprint,
        );
        $attempts = $this->prequalification->submittedAttemptsForEvaluation($tenderId, $candidateIds);
        $candidateAttemptIds = [];
        $submissions = [];
        foreach ($attempts as $attempt) {
            if ((int) $attempt['package_business_version'] !== (int) $context['package_business_version']) {
                continue;
            }
            $candidateAttemptIds[] = (string) $attempt['attempt_id'];
            $pins = $this->decodePins($attempt['evidence_pins']);
            if ($pins === null) {
                return ['status' => 'unavailable'];
            }

            $fileIds = array_values(array_unique(array_column($pins, 'fileVersionId')));
            if ($fileIds === [] || count($fileIds) !== count($pins)) {
                return ['status' => 'unavailable'];
            }
            $versions = $this->fileVersions->findOriginalTenderPrequalificationVersions(
                $fileIds,
                $context['project_id'],
                $attempt['company_id'],
                $tenderId,
                $attempt['registration_id'],
                (int) $attempt['registration_business_version'],
            );
            if (count($versions) !== count($fileIds)) {
                return ['status' => 'unavailable'];
            }
            $byId = [];
            foreach ($versions as $version) {
                $byId[$version->id] = $version;
            }
            $evidence = [];
            foreach ($pins as $pin) {
                $version = $byId[$pin['fileVersionId']] ?? null;
                if ($version === null || $version->evidenceKind !== $pin['evidenceKind']) {
                    return ['status' => 'unavailable'];
                }
                $evidence[] = [
                    'file_version_id' => $version->id,
                    'filename' => $version->filename,
                    'media_type' => $version->mediaType,
                    'evidence_kind' => $version->evidenceKind,
                    'server_recorded_at' => $version->serverRecordedAt,
                    'expires_at' => $version->expiresAt,
                ];
            }
            $submissions[] = [
                'attempt_id' => $attempt['attempt_id'],
                'registration_id' => $attempt['registration_id'],
                'company_id' => $attempt['company_id'],
                'registration_business_version' => (int) $attempt['current_registration_business_version'],
                'registration_record_version' => (int) $attempt['current_registration_record_version'],
                'attempt_number' => (int) $attempt['attempt_number'],
                'package_business_version' => (int) $attempt['package_business_version'],
                'submitted_at' => $attempt['submitted_at'],
                'evidence' => $evidence,
            ];
        }

        if ($candidateIds === null) {
            $this->queueProjections->put(
                $actor->id,
                $actor->company_id,
                $context['project_id'],
                $tenderId,
                (int) $context['package_business_version'],
                $grantFingerprint,
                $candidateAttemptIds,
            );
        }

        return ['status' => 'ready', 'data' => [
            'tender_id' => $tenderId,
            'project_id' => $context['project_id'],
            'criteria' => $criteria,
            'submissions' => $submissions,
        ]];
    }

    private function authorized(User $user, string $accountId, string $companyId, string $tenderId, string $projectId): bool
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || $actor->id !== $accountId || $actor->company_id !== $companyId) {
            return false;
        }

        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id,
            'tender.prequalification.evaluate',
            ScopedGrantScope::tender($projectId, $tenderId),
            AppointmentRequirement::None,
            now(),
            self::AUTHORIZED_ROLE_IDS,
            phase: 'Tender',
            recordState: 'published',
        )) !== [];
    }

    /** @return list<array{fileVersionId:string,evidenceKind:string}>|null */
    private function decodePins(mixed $value): ?array
    {
        try {
            if (is_string($value)) {
                $value = json_decode($value, true, 512, JSON_THROW_ON_ERROR);
            }
        } catch (JsonException) {
            return null;
        }
        if (! is_array($value) || ! array_is_list($value) || $value === []) {
            return null;
        }
        $pins = [];
        foreach ($value as $pin) {
            if (! is_array($pin) || ! is_string($pin['fileVersionId'] ?? null) || ! is_string($pin['evidenceKind'] ?? null)) {
                return null;
            }
            $pins[] = ['fileVersionId' => $pin['fileVersionId'], 'evidenceKind' => $pin['evidenceKind']];
        }

        return $pins;
    }
}
