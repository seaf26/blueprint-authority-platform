<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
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
    ) {}

    /** @param array<string,mixed> $input
     * @return array<string,mixed>
     */
    public function execute(User $user, string $tenderId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Client', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        $canonical = [
            'expected_concurrency_version' => (int) $input['expected_concurrency_version'],
            'business_version' => (int) $input['business_version'],
            'attempt_id' => $input['attempt_id'],
            'attempt_version' => (int) $input['attempt_version'],
            'criteria_id' => $input['criteria_id'],
            'criteria_version' => (int) $input['criteria_version'],
            'decision' => $input['decision'],
            'score' => (int) $input['score'],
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
                    || $prior['actor_customer_account_id'] !== $actor->id || ! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $result = json_decode($prior['result'], true, 512, JSON_THROW_ON_ERROR);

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

            if (! is_string($context['work_field_id'] ?? null)
                || ! $this->prequalification->activeCriteriaStandardForUpdate(
                    $context['project_id'],
                    $context['work_field_id'],
                    $canonical['criteria_id'],
                    $canonical['criteria_version'],
                )) {
                return ['status' => 'criteria-unavailable'];
            }
            $pins = $this->decodePins($context['evidence_pins']);
            if ($pins === null) {
                return ['status' => 'source-unavailable'];
            }
            $evidenceRefs = [];
            foreach ($pins as $pin) {
                if (! is_string($pin['fileVersionId'] ?? null) || ! is_string($pin['evidenceKind'] ?? null)) {
                    return ['status' => 'source-unavailable'];
                }
                $evidenceRefs[] = [
                    'fileVersionId' => $pin['fileVersionId'],
                    'evidenceKind' => $pin['evidenceKind'],
                    'reference' => $pin['evidenceRef'] ?? null,
                ];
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
                'criteria_id' => $canonical['criteria_id'],
                'criteria_version' => $canonical['criteria_version'],
                'decision' => $canonical['decision'],
                'score' => $canonical['score'],
                'reason' => $canonical['reason'],
                'role_reference' => $roles[0],
            ];

            $result = $this->prequalification->commitEvaluation($facts, $evidenceRefs);
            DB::afterCommit(fn () => $this->queueProjections->invalidateTender($tenderId));

            return ['status' => 'committed', 'result' => $result];
        });
    }

    /** @return list<string> */
    private function authorizedRoles(User $user, string $accountId, string $companyId, string $tenderId, string $projectId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || $actor->id !== $accountId || $actor->company_id !== $companyId
            || ! in_array('Client', $actor->company->company_types, true)) {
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
}
