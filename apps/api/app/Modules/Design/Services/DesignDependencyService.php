<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Models\DesignAppointment;
use App\Modules\Design\Repositories\Contracts\DesignDependencyRepository;
use App\Modules\Foundation\Authorization\ActionAuthorizationRequest;
use App\Modules\Foundation\Authorization\ActionScope;
use App\Modules\Foundation\Authorization\CurrentActionExecutionGuard;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

final readonly class DesignDependencyService
{
    private const PERMISSION = 'design.dependency.record';

    private const CLOSE_PERMISSION = 'design.dependency.close';

    private const ACTOR_ROLE = 'consultant-project-director';

    /** @var list<string> */
    private const DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private CurrentActionExecutionGuard $actionGuard,
        private DesignWorkspaceAccess $workspaceAccess,
        private DesignDependencyRepository $dependencies,
        private ProjectReadReferenceReader $projects,
    ) {}

    /** @param array{command_id: string, upstream_discipline: string, blocked_discipline: string, reason: string, responsible_customer_account_id: string} $input
     * @return array{status: string, record: array<string, mixed>|null}
     */
    public function record(User $user, string $projectId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! $this->authority->canPerformProjectAction(
            $user,
            self::PERMISSION,
            $projectId,
            AppointmentRequirement::Design,
            [self::ACTOR_ROLE],
            phase: 'Design',
            designDisciplines: [$input['upstream_discipline'], $input['blocked_discipline']],
        )) {
            return ['status' => 'denied', 'record' => null];
        }

        if ($input['upstream_discipline'] === $input['blocked_discipline']
            || ! in_array($input['upstream_discipline'], self::DISCIPLINES, true)
            || ! in_array($input['blocked_discipline'], self::DISCIPLINES, true)
            || trim($input['reason']) === '') {
            return ['status' => 'invalid', 'record' => null];
        }

        if (! $this->workspaceAccess->customerAccountCanRead(
            $input['responsible_customer_account_id'],
            $projectId,
            [$input['upstream_discipline'], $input['blocked_discipline']],
        )) {
            return ['status' => 'responsible-ineligible', 'record' => null];
        }

        $reason = trim($input['reason']);
        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'upstream_discipline' => $input['upstream_discipline'],
            'blocked_discipline' => $input['blocked_discipline'],
            'reason' => $reason,
            'responsible_customer_account_id' => $input['responsible_customer_account_id'],
        ], JSON_THROW_ON_ERROR));

        try {
            $outcome = null;
            $decision = $this->actionGuard->execute(
                new ActionAuthorizationRequest(
                    self::PERMISSION,
                    new ActionScope($projectId, $actor->company_id),
                    $input['command_id'],
                ),
                function () use (&$outcome, $user, $actor, $projectId, $input, $reason, $fingerprint): void {
                    $outcome = DB::transaction(function () use ($user, $actor, $projectId, $input, $reason, $fingerprint): array {
                        if (! $this->currentPolicyAllows($user, $actor, $projectId, $input)) {
                            return ['status' => 'denied', 'record' => null];
                        }

                        $receipt = $this->dependencies->findCommandReceipt($input['command_id']);
                        if ($receipt !== null) {
                            return hash_equals($receipt['command_fingerprint'], $fingerprint)
                                ? ['status' => 'replayed', 'record' => json_decode($receipt['result'], true, 512, JSON_THROW_ON_ERROR)]
                                : ['status' => 'retry-conflict', 'record' => null];
                        }

                        $now = now();
                        $record = $this->dependencies->create([
                            'project_id' => $projectId,
                            'upstream_discipline' => $input['upstream_discipline'],
                            'blocked_discipline' => $input['blocked_discipline'],
                            'reason' => $reason,
                            'responsible_customer_account_id' => $input['responsible_customer_account_id'],
                            'status' => 'open',
                            'record_version' => 1,
                            'business_revision' => 1,
                            'command_id' => $input['command_id'],
                            'command_fingerprint' => $fingerprint,
                            'recorded_by_customer_account_id' => $actor->id,
                            'recorded_at' => $now,
                        ]);
                        $result = $this->toResult($record);
                        $this->dependencies->saveCommandReceipt([
                            'command_id' => $input['command_id'],
                            'command_fingerprint' => $fingerprint,
                            'dependency_id' => $record['id'],
                            'result' => json_encode($result, JSON_THROW_ON_ERROR),
                        ]);
                        $this->dependencies->recordChange([
                            'actorId' => $actor->id,
                            'companyId' => $actor->company_id,
                            'projectId' => $projectId,
                            'commandId' => $input['command_id'],
                            'record' => $record,
                        ]);

                        return ['status' => 'recorded', 'record' => $result];
                    });
                },
            );

            if (! $decision->allowed || $outcome === null) {
                return ['status' => 'denied', 'record' => null];
            }

            return $outcome;
        } catch (QueryException $exception) {
            if (! $this->currentPolicyAllows($user, $actor, $projectId, $input)) {
                return ['status' => 'denied', 'record' => null];
            }

            $receipt = $this->dependencies->findCommandReceipt($input['command_id']);
            if ($receipt !== null) {
                return hash_equals($receipt['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'record' => json_decode($receipt['result'], true, 512, JSON_THROW_ON_ERROR)]
                    : ['status' => 'retry-conflict', 'record' => null];
            }

            throw $exception;
        }
    }

    /** @param array{command_id: string, expected_record_version: int, resolution: string} $input
     * @return array{status: string, record: array<string, mixed>|null}
     */
    public function close(User $user, string $projectId, string $dependencyId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $candidate = $this->dependencies->findForProject($projectId, $dependencyId);
        if ($actor === null || $candidate === null || ! $this->hasCloseAuthority($actor->id, $projectId, $candidate)) {
            return ['status' => 'denied', 'record' => null];
        }

        $resolution = trim($input['resolution']);
        if ($resolution === '') {
            return ['status' => 'invalid', 'record' => null];
        }
        $fingerprint = hash('sha256', json_encode([
            'action' => self::CLOSE_PERMISSION,
            'project_id' => $projectId,
            'dependency_id' => $dependencyId,
            'expected_record_version' => $input['expected_record_version'],
            'resolution' => $resolution,
        ], JSON_THROW_ON_ERROR));

        try {
            $outcome = null;
            $decision = $this->actionGuard->execute(
                new ActionAuthorizationRequest(
                    self::CLOSE_PERMISSION,
                    new ActionScope($projectId, $actor->company_id),
                    $input['command_id'],
                ),
                function () use (&$outcome, $user, $actor, $projectId, $dependencyId, $candidate, $input, $resolution, $fingerprint): void {
                    $outcome = DB::transaction(function () use ($user, $actor, $projectId, $dependencyId, $candidate, $input, $resolution, $fingerprint): array {
                        if (! $this->currentClosePolicyAllows($user, $actor, $projectId, $candidate)) {
                            return ['status' => 'denied', 'record' => null];
                        }

                        $current = $this->dependencies->findForProject($projectId, $dependencyId, lock: true);
                        if ($current === null) {
                            return ['status' => 'denied', 'record' => null];
                        }

                        $receipt = $this->dependencies->findCommandReceipt($input['command_id'], lock: true);
                        if ($receipt !== null) {
                            return hash_equals($receipt['command_fingerprint'], $fingerprint)
                                ? ['status' => 'replayed', 'record' => json_decode($receipt['result'], true, 512, JSON_THROW_ON_ERROR)]
                                : ['status' => 'retry-conflict', 'record' => null];
                        }

                        if ($current['status'] !== 'open'
                            || (int) $current['record_version'] !== $input['expected_record_version']) {
                            return ['status' => 'version-conflict', 'record' => null];
                        }

                        $now = now();
                        $closed = $this->dependencies->close($projectId, $dependencyId, $input['expected_record_version'], [
                            'status' => 'closed',
                            'resolution' => $resolution,
                            'record_version' => $input['expected_record_version'] + 1,
                            'business_revision' => ((int) $current['business_revision']) + 1,
                            'closed_by_customer_account_id' => $actor->id,
                            'closed_at' => $now,
                        ]);
                        if ($closed === null) {
                            return ['status' => 'version-conflict', 'record' => null];
                        }

                        $result = $this->toResult($closed);
                        $this->dependencies->saveCommandReceipt([
                            'command_id' => $input['command_id'],
                            'command_fingerprint' => $fingerprint,
                            'dependency_id' => $dependencyId,
                            'result' => json_encode($result, JSON_THROW_ON_ERROR),
                        ]);
                        $this->dependencies->recordChange([
                            'action' => self::CLOSE_PERMISSION,
                            'actorId' => $actor->id,
                            'companyId' => $actor->company_id,
                            'projectId' => $projectId,
                            'commandId' => $input['command_id'],
                            'record' => $closed,
                        ]);

                        return ['status' => 'closed', 'record' => $result];
                    });
                },
            );

            if (! $decision->allowed || $outcome === null) {
                return ['status' => 'denied', 'record' => null];
            }

            return $outcome;
        } catch (QueryException $exception) {
            if (! $this->currentClosePolicyAllows($user, $actor, $projectId, $candidate)) {
                return ['status' => 'denied', 'record' => null];
            }

            $receipt = $this->dependencies->findCommandReceipt($input['command_id']);
            if ($receipt !== null) {
                return hash_equals($receipt['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'record' => json_decode($receipt['result'], true, 512, JSON_THROW_ON_ERROR)]
                    : ['status' => 'retry-conflict', 'record' => null];
            }

            throw $exception;
        }
    }

    /** @param array{command_id: string, upstream_discipline: string, blocked_discipline: string, reason: string, responsible_customer_account_id: string} $input */
    private function currentPolicyAllows(User $user, CustomerAccount $actor, string $projectId, array $input): bool
    {
        $currentActor = $this->authority->customerAccountFor($user);

        return $currentActor !== null
            && $currentActor->id === $actor->id
            && $currentActor->company_id === $actor->company_id
            && $this->authority->customerAccountCanPerformProjectAction(
                $actor->id,
                self::PERMISSION,
                $projectId,
                AppointmentRequirement::Design,
                [self::ACTOR_ROLE],
                phase: 'Design',
                designDisciplines: [$input['upstream_discipline'], $input['blocked_discipline']],
            )
            && $this->workspaceAccess->customerAccountCanRead(
                $input['responsible_customer_account_id'],
                $projectId,
                [$input['upstream_discipline'], $input['blocked_discipline']],
            );
    }

    /** @param list<string> $visibleDisciplines
     * @return list<array<string, mixed>>
     */
    public function listForProject(User $user, string $projectId, array $visibleDisciplines): array
    {
        if ($visibleDisciplines === []) {
            return [];
        }

        $accountId = $this->authority->customerAccountFor($user)->id ?? '';

        return $this->dependencies->listForProject($projectId)
            ->filter(static fn (object $row): bool => in_array($row->upstream_discipline, $visibleDisciplines, true)
                && in_array($row->blocked_discipline, $visibleDisciplines, true))
            ->map(function (object $row) use ($accountId, $projectId): array {
                $record = (array) $row;

                return $this->toResult($record, $this->canClose($accountId, $projectId, $record));
            })
            ->all();
    }

    /** @return list<array{upstream_discipline:string,blocked_discipline:string}> */
    public function recordablePairs(User $user, string $projectId): array
    {
        $pairs = [];
        foreach (self::DISCIPLINES as $upstream) {
            foreach (self::DISCIPLINES as $blocked) {
                if ($upstream === $blocked) {
                    continue;
                }
                if ($this->authority->canPerformProjectAction(
                    $user,
                    self::PERMISSION,
                    $projectId,
                    AppointmentRequirement::Design,
                    [self::ACTOR_ROLE],
                    phase: 'Design',
                    designDisciplines: [$upstream, $blocked],
                )) {
                    $pairs[] = ['upstream_discipline' => $upstream, 'blocked_discipline' => $blocked];
                }
            }
        }

        return $pairs;
    }

    /** @return array{status:string,items:list<array{customer_account_id:string,label:string}>} */
    public function eligibleResponsibles(User $user, string $projectId, string $upstreamDiscipline, string $blockedDiscipline): array
    {
        if ($upstreamDiscipline === $blockedDiscipline
            || ! in_array($upstreamDiscipline, self::DISCIPLINES, true)
            || ! in_array($blockedDiscipline, self::DISCIPLINES, true)
            || ! $this->authority->canPerformProjectAction(
                $user,
                self::PERMISSION,
                $projectId,
                AppointmentRequirement::Design,
                [self::ACTOR_ROLE],
                phase: 'Design',
                designDisciplines: [$upstreamDiscipline, $blockedDiscipline],
            )) {
            return ['status' => 'denied', 'items' => []];
        }

        $project = $this->projects->find($projectId);
        if ($project === null || $project->ownerCompanyId === null) {
            return ['status' => 'denied', 'items' => []];
        }

        $companies = [$project->ownerCompanyId => AppointmentRequirement::None];
        foreach (DesignAppointment::query()
            ->where('project_id', $projectId)
            ->where('status', 'active')
            ->where('effective_from', '<=', now())
            ->where('effective_until', '>', now())
            ->distinct()
            ->pluck('consultant_company_id') as $companyId) {
            $companies[$companyId] = AppointmentRequirement::Design;
        }

        $eligible = [];
        foreach ($companies as $companyId => $appointmentRequirement) {
            foreach ($this->authority->activeCustomerAccountsForProjectAction(
                $companyId,
                'design.workspace.read',
                $projectId,
                $appointmentRequirement,
                allowedRoleIds: null,
                phase: 'Design',
                designDisciplines: [$upstreamDiscipline, $blockedDiscipline],
            ) as $account) {
                $eligible[$account->id] = ['customer_account_id' => $account->id, 'label' => $account->label];
            }
        }

        $items = array_values($eligible);
        usort($items, static fn (array $left, array $right): int => [$left['label'], $left['customer_account_id']] <=> [$right['label'], $right['customer_account_id']]);

        return ['status' => 'available', 'items' => $items];
    }

    /** @param array<string, mixed> $record */
    private function canClose(string $accountId, string $projectId, array $record): bool
    {
        return $accountId !== ''
            && $record['status'] === 'open'
            && $this->hasCloseAuthority($accountId, $projectId, $record);
    }

    /** @param array<string, mixed> $record */
    private function hasCloseAuthority(string $accountId, string $projectId, array $record): bool
    {
        return $accountId !== ''
            && $this->authority->customerAccountCanPerformProjectAction(
                $accountId,
                self::CLOSE_PERMISSION,
                $projectId,
                AppointmentRequirement::Design,
                [self::ACTOR_ROLE],
                phase: 'Design',
                designDisciplines: [$record['upstream_discipline'], $record['blocked_discipline']],
            );
    }

    /** @param array<string, mixed> $record */
    private function currentClosePolicyAllows(User $user, CustomerAccount $actor, string $projectId, array $record): bool
    {
        $currentActor = $this->authority->customerAccountFor($user);

        return $currentActor !== null
            && $currentActor->id === $actor->id
            && $currentActor->company_id === $actor->company_id
            && $this->hasCloseAuthority($actor->id, $projectId, $record);
    }

    /** @param array<string, mixed> $record
     * @return array<string, mixed>
     */
    private function toResult(array $record, bool $canClose = false): array
    {
        return [
            'id' => $record['id'],
            'project_id' => $record['project_id'],
            'upstream_discipline' => $record['upstream_discipline'],
            'blocked_discipline' => $record['blocked_discipline'],
            'reason' => $record['reason'],
            'responsible_customer_account_id' => $record['responsible_customer_account_id'],
            'status' => $record['status'],
            'record_version' => (int) $record['record_version'],
            'business_revision' => (int) $record['business_revision'],
            'recorded_by_customer_account_id' => $record['recorded_by_customer_account_id'],
            'recorded_at' => $record['recorded_at'],
            'resolution' => $record['resolution'] ?? null,
            'closed_by_customer_account_id' => $record['closed_by_customer_account_id'] ?? null,
            'closed_at' => $record['closed_at'] ?? null,
            'can_close' => $canClose && $record['status'] === 'open',
        ];
    }
}
