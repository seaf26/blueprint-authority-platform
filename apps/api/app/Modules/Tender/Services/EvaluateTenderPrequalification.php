<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Tender\Repositories\Contracts\TenderPrequalificationRepository;
use Illuminate\Support\Facades\DB;
use JsonException;

final readonly class EvaluateTenderPrequalification
{
    /** @var list<string> */
    private const AUTHORIZED_ROLE_IDS = ['owner-technical-evaluator'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderPrequalificationRepository $prequalification,
        private TenderEvaluationQueueProjectionCache $queueProjections,
        private ProjectNotifications $projectNotifications,
    ) {}

    /** @param array<string,mixed> $input
     * @return array<string,mixed>
     */
    public function execute(User $user, string $tenderId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! OwnerTenderCompanyType::accepts($actor->company->company_types)) {
            return ['status' => 'denied'];
        }

        $canonical = [
            'expected_concurrency_version' => (int) $input['expected_concurrency_version'],
            'business_version' => (int) $input['business_version'],
            'attempt_id' => $input['attempt_id'],
            'attempt_version' => (int) $input['attempt_version'],
            'requirements_version_id' => $input['requirements_version_id'],
            'decision' => $input['decision'],
            'reason' => $input['reason'] ?? null,
        ];
        $fingerprint = hash('sha256', json_encode(['tender_id' => $tenderId, 'actor_id' => $actor->id, ...$canonical], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($user, $actor, $tenderId, $commandId, $canonical, $fingerprint): array {
            $context = $this->prequalification->evaluationCommandContextForUpdate($tenderId, $canonical['attempt_id']);
            if ($context === null || $context['owner_company_id'] !== $actor->company_id) {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->authorizedRoles($user, $actor->id, $actor->company_id, $tenderId, $context['project_id']);
            if ($roles === []) {
                return ['status' => 'denied'];
            }

            $prior = $this->prequalification->commandForUpdate($commandId);
            if ($prior !== null) {
                if ($prior['tender_package_id'] !== $tenderId || $prior['registration_id'] !== $context['registration_id']
                    || $prior['project_id'] !== $context['project_id']
                    || $prior['actor_customer_account_id'] !== $actor->id
                    || $prior['command_type'] !== 'evaluate'
                    || ! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                try {
                    $result = json_decode($prior['result'], true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                $decision = $this->prequalification->decisionForCommandForUpdate($commandId);
                $expectedEvidenceRefs = $this->evidenceRefs($context['evidence_pins']);
                $event = is_array($result) && is_string($result['result_id'] ?? null) && is_string($result['event_id'] ?? null)
                    ? $this->prequalification->evaluationEventForDecisionForUpdate($result['result_id'], $result['event_id'])
                    : null;
                try {
                    $recordedEvidenceRefs = $decision === null
                        ? null
                        : json_decode($decision['evidence_refs'], true, 512, JSON_THROW_ON_ERROR);
                    $eventPayload = $event === null
                        ? null
                        : json_decode($event['payload'], true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                if (! is_array($result) || ($result['outcome'] ?? null) !== 'committed'
                    || ! is_string($result['result_id'] ?? null) || ! is_string($result['event_id'] ?? null)
                    || $decision === null || $decision['id'] !== $result['result_id']
                    || $decision['attempt_id'] !== $canonical['attempt_id']
                    || $decision['tender_package_id'] !== $tenderId
                    || $decision['registration_id'] !== $context['registration_id']
                    || $decision['requirements_version_id'] !== $canonical['requirements_version_id']
                    || $decision['decision'] !== $canonical['decision']
                    || $decision['reason'] !== $canonical['reason']
                    || $decision['evaluator_customer_account_id'] !== $actor->id
                    || ! hash_equals($decision['command_fingerprint'], $fingerprint)
                    || $expectedEvidenceRefs === null
                    || $this->canonicalizeJson($recordedEvidenceRefs) !== $this->canonicalizeJson($expectedEvidenceRefs)
                    || $event === null || $event['event_id'] !== $result['event_id']
                    || $event['scope_company_id'] !== $context['owner_company_id']
                    || $event['scope_project_id'] !== $context['project_id']
                    || ! is_array($eventPayload) || ($eventPayload['eventId'] ?? null) !== $result['event_id']
                    || ($eventPayload['causationId'] ?? null) !== $commandId
                    || $this->canonicalizeJson($eventPayload['source'] ?? null) !== $this->canonicalizeJson([
                        'recordType' => 'tender.qualification',
                        'recordId' => $result['result_id'],
                        'businessVersion' => (int) $context['package_business_version'],
                    ])
                    || ($eventPayload['payload']['transition'] ?? null) !== 'tender.prequalification.evaluate'
                    || ($eventPayload['payload']['decision'] ?? null) !== $canonical['decision']
                    || ($eventPayload['payload']['requirementsVersionId'] ?? null) !== $canonical['requirements_version_id']
                    || $this->canonicalizeJson($eventPayload['payload']['evidenceRefs'] ?? null) !== $this->canonicalizeJson($expectedEvidenceRefs)) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($this->prequalification->decisionExistsForAttempt($canonical['attempt_id'])) {
                return ['status' => 'already-decided'];
            }
            if ($canonical['business_version'] !== (int) $context['package_business_version']
                || $canonical['expected_concurrency_version'] !== (int) $context['registration_record_version']) {
                return ['status' => 'stale-version'];
            }
            if ($canonical['attempt_version'] !== (int) $context['attempt_number']
                || (int) $context['attempt_package_business_version'] !== (int) $context['package_business_version']) {
                return ['status' => 'stale-attempt'];
            }

            if (($context['requirements_version_id'] ?? null) !== $canonical['requirements_version_id']
                || ($context['attempt_requirements_version_id'] ?? null) !== $canonical['requirements_version_id']) {
                return ['status' => 'requirements-version-unavailable'];
            }
            $evidenceRefs = $this->evidenceRefs($context['evidence_pins']);
            if ($evidenceRefs === null) {
                return ['status' => 'source-unavailable'];
            }
            $facts = [
                'tender_id' => $tenderId,
                'registration_id' => $context['registration_id'],
                'project_id' => $context['project_id'],
                'owner_company_id' => $context['owner_company_id'],
                'actor_id' => $actor->id,
                'command_id' => $commandId,
                'fingerprint' => $fingerprint,
                'package_business_version' => (int) $context['package_business_version'],
                'registration_record_version' => (int) $context['registration_record_version'],
                'attempt_id' => $canonical['attempt_id'],
                'requirements_version_id' => $canonical['requirements_version_id'],
                'decision' => $canonical['decision'],
                'reason' => $canonical['reason'],
                'role_reference' => $roles[0],
            ];

            $result = $this->prequalification->commitEvaluation($facts, $evidenceRefs);
            $representativeAccountId = $context['representative_customer_account_id'] ?? null;
            if (is_string($representativeAccountId)) {
                $this->projectNotifications->recordIfCurrent(
                    $result['event_id'],
                    $context['project_id'],
                    $representativeAccountId,
                    TenderPrequalificationDecisionNoticeResolver::SOURCE_TYPE,
                    $result['result_id'],
                    (int) $context['package_business_version'],
                );
            }
            DB::afterCommit(fn () => $this->queueProjections->invalidateTender($tenderId));

            return ['status' => 'committed', 'result' => $result];
        });
    }

    /** @return list<string> */
    private function authorizedRoles(User $user, string $accountId, string $companyId, string $tenderId, string $projectId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || $actor->id !== $accountId || $actor->company_id !== $companyId
            || ! OwnerTenderCompanyType::accepts($actor->company->company_types)) {
            return [];
        }

        return array_values(array_intersect(self::AUTHORIZED_ROLE_IDS, $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id,
            'tender.prequalification.evaluate',
            ScopedGrantScope::tender($projectId, $tenderId),
            AppointmentRequirement::None,
            now(),
            self::AUTHORIZED_ROLE_IDS,
            phase: 'Tender',
            recordState: 'published',
        ))));
    }

    /** @return list<array<string,mixed>>|null */
    private function decodePins(mixed $pins): ?array
    {
        try {
            $decoded = is_string($pins) ? json_decode($pins, true, 512, JSON_THROW_ON_ERROR) : $pins;
        } catch (JsonException) {
            return null;
        }

        return is_array($decoded) && array_is_list($decoded) ? $decoded : null;
    }

    /** @return list<array{fileVersionId:string,evidenceKind:string,reference:mixed}>|null */
    private function evidenceRefs(mixed $pinsValue): ?array
    {
        $pins = $this->decodePins($pinsValue);
        if ($pins === null) {
            return null;
        }
        $refs = [];
        foreach ($pins as $pin) {
            if (! is_string($pin['fileVersionId'] ?? null) || ! is_string($pin['evidenceKind'] ?? null)) {
                return null;
            }
            $refs[] = [
                'fileVersionId' => $pin['fileVersionId'],
                'evidenceKind' => $pin['evidenceKind'],
                'reference' => $pin['evidenceRef'] ?? null,
            ];
        }

        return $refs;
    }

    private function canonicalizeJson(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        foreach ($value as $key => $child) {
            $value[$key] = $this->canonicalizeJson($child);
        }
        if (! array_is_list($value)) {
            ksort($value);
        }

        return $value;
    }
}
