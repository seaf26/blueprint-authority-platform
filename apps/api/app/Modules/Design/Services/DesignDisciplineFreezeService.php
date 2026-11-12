<?php

namespace App\Modules\Design\Services;

use Closure;
use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineFreezeRepository;
use App\Modules\Foundation\Authorization\ActionAuthorizationRequest;
use App\Modules\Foundation\Authorization\ActionScope;
use App\Modules\Foundation\Authorization\CurrentActionExecutionGuard;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

final readonly class DesignDisciplineFreezeService
{
    private const OWNER_CEO = 'owner-ceo';

    private const CONSULTANT_DIRECTOR = 'consultant-project-director';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private CurrentActionExecutionGuard $actionGuard,
        private ProjectReadReferenceReader $projects,
        private DesignDisciplineFreezeRepository $freezes,
        private DesignWorkspaceAccess $workspaceAccess,
    ) {}

    /** @param array{command_id:string,target_record_id:string,target_business_version:int,expected_record_version:int} $input
     * @return array{status:string,record:array<string,mixed>|null,blockers?:list<array<string,mixed>>}
     */
    public function freeze(User $user, string $projectId, string $discipline, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        $package = $this->freezes->packageForUpdate($projectId, $discipline);
        if ($actor === null || $project === null || $package === null) {
            return ['status' => 'inaccessible', 'record' => null];
        }
        if ($package['id'] !== $input['target_record_id']) {
            return ['status' => 'target-mismatch', 'record' => null];
        }
        $role = $this->freezeRole($user, $projectId, $discipline, $actor->company_id === $project->ownerCompanyId);
        if ($role === null) {
            return ['status' => 'denied', 'record' => null];
        }

        $fingerprint = hash('sha256', json_encode([
            'projectId' => $projectId,
            'discipline' => $discipline,
            'packageId' => $package['id'],
            'targetBusinessVersion' => $input['target_business_version'],
            'expectedConcurrencyVersion' => $input['expected_record_version'],
            'commandType' => 'design.discipline.freeze',
        ], JSON_THROW_ON_ERROR));
        $result = null;
        $authorization = $this->actionGuard->execute(
            new ActionAuthorizationRequest('design.discipline.freeze', new ActionScope($projectId, $actor->company_id), $package['id']),
            function () use (&$result, $user, $actor, $project, $projectId, $discipline, $input, $fingerprint, $role): void {
                try {
                    $result = DB::transaction(function () use ($user, $actor, $project, $projectId, $discipline, $input, $fingerprint, $role): array {
                        $package = $this->freezes->packageForUpdate($projectId, $discipline);
                        $currentActor = $this->authority->customerAccountFor($user);
                        if ($package === null || $currentActor === null || $currentActor->id !== $actor->id
                            || $currentActor->company_id !== $actor->company_id) {
                            return ['status' => 'inaccessible', 'record' => null];
                        }
                        if ($package['id'] !== $input['target_record_id']) {
                            return ['status' => 'target-mismatch', 'record' => null];
                        }
                        if ($this->freezeRole($user, $projectId, $discipline, $actor->company_id === $project->ownerCompanyId) !== $role) {
                            return ['status' => 'denied', 'record' => null];
                        }

                        $prior = $this->freezes->command($input['command_id']);
                        if ($prior !== null) {
                            return $this->commandResult($prior, $actor->id, $fingerprint);
                        }
                        $currentRole = $this->freezeRole($user, $projectId, $discipline, $actor->company_id === $project->ownerCompanyId);
                        if ($currentRole !== $role) {
                            return ['status' => 'denied', 'record' => null];
                        }
                        if ((int) $package['record_version'] !== $input['expected_record_version']
                            || (int) $package['business_revision'] !== $input['target_business_version']) {
                            return ['status' => 'stale', 'record' => null];
                        }
                        if ($package['state'] === 'frozen') {
                            return ['status' => 'already-frozen', 'record' => null];
                        }
                        $conditions = $this->freezes->freezeConditions($projectId, $discipline);
                        if ($conditions['blockers'] !== []) {
                            return ['status' => 'blocked', 'record' => null, 'blockers' => $conditions['blockers']];
                        }

                        return [
                            'status' => 'frozen',
                            'record' => $this->freezes->commitFreeze([
                                'package' => $package,
                                'project_id' => $projectId,
                                'discipline' => $discipline,
                                'company_id' => $actor->company_id,
                                'actor_id' => $actor->id,
                                'role_reference' => $role,
                                'command_id' => $input['command_id'],
                                'fingerprint' => $fingerprint,
                                'snapshot' => $conditions['snapshot'],
                            ]),
                        ];
                    });
                } catch (QueryException $exception) {
                    $result = $this->recoverCommandReceiptCollision(
                        $exception,
                        $input['command_id'],
                        $actor->id,
                        $fingerprint,
                        fn (): bool => $this->currentActorMatches($user, $actor)
                            && $this->freezeRole($user, $projectId, $discipline, $actor->company_id === $project->ownerCompanyId) === $role,
                    );
                }
            },
        );

        return ! $authorization->allowed || $result === null ? ['status' => 'denied', 'record' => null] : $result;
    }

    /** @param array{command_id:string,target_record_id:string,target_business_version:int,expected_record_version:int,reason:string} $input
     * @return array{status:string,record:array<string,mixed>|null}
     */
    public function unfreeze(User $user, string $projectId, string $discipline, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        $package = $this->freezes->packageForUpdate($projectId, $discipline);
        if ($actor === null || $project === null || $package === null) {
            return ['status' => 'inaccessible', 'record' => null];
        }
        if ($package['id'] !== $input['target_record_id']) {
            return ['status' => 'target-mismatch', 'record' => null];
        }
        $role = $this->unfreezeRole($user, $projectId, $discipline, $actor->company_id === $project->ownerCompanyId);
        if ($role === null) {
            return ['status' => 'denied', 'record' => null];
        }
        $fingerprint = hash('sha256', json_encode([
            'projectId' => $projectId,
            'discipline' => $discipline,
            'packageId' => $package['id'],
            'targetBusinessVersion' => $input['target_business_version'],
            'expectedConcurrencyVersion' => $input['expected_record_version'],
            'reason' => $input['reason'],
            'commandType' => 'design.discipline.unfreeze',
        ], JSON_THROW_ON_ERROR));
        $result = null;
        $authorization = $this->actionGuard->execute(
            new ActionAuthorizationRequest(
                'design.discipline.unfreeze',
                new ActionScope($projectId, $project->ownerCompanyId),
                $package['id'],
            ),
            function () use (&$result, $user, $actor, $project, $projectId, $discipline, $input, $fingerprint, $role): void {
                try {
                    $result = DB::transaction(function () use ($user, $actor, $project, $projectId, $discipline, $input, $fingerprint, $role): array {
                        $package = $this->freezes->packageForUpdate($projectId, $discipline);
                        $currentActor = $this->authority->customerAccountFor($user);
                        if ($package === null || $currentActor === null || $currentActor->id !== $actor->id
                            || $currentActor->company_id !== $actor->company_id) {
                            return ['status' => 'inaccessible', 'record' => null];
                        }
                        if ($package['id'] !== $input['target_record_id']) {
                            return ['status' => 'target-mismatch', 'record' => null];
                        }
                        if ($this->unfreezeRole($user, $projectId, $discipline, $actor->company_id === $project->ownerCompanyId) !== $role) {
                            return ['status' => 'denied', 'record' => null];
                        }

                        $prior = $this->freezes->command($input['command_id']);
                        if ($prior !== null) {
                            return $this->commandResult($prior, $actor->id, $fingerprint);
                        }
                        if ((int) $package['record_version'] !== $input['expected_record_version']
                            || (int) $package['business_revision'] !== $input['target_business_version']) {
                            return ['status' => 'stale', 'record' => null];
                        }
                        if ($package['state'] !== 'frozen') {
                            return ['status' => 'not-frozen', 'record' => null];
                        }
                        $priorFreeze = $this->freezes->freezeForPackageVersion(
                            $projectId,
                            $package['id'],
                            (int) $package['business_revision'],
                            true,
                        );
                        if ($priorFreeze === null) {
                            return ['status' => 'not-frozen', 'record' => null];
                        }

                        return [
                            'status' => 'unfrozen',
                            'record' => $this->freezes->commitUnfreeze([
                                'package' => $package,
                                'prior_freeze' => $priorFreeze,
                                'project_id' => $projectId,
                                'discipline' => $discipline,
                                'company_id' => $project->ownerCompanyId,
                                'actor_id' => $actor->id,
                                'role_reference' => $role,
                                'command_id' => $input['command_id'],
                                'fingerprint' => $fingerprint,
                                'reason' => $input['reason'],
                            ]),
                        ];
                    });
                } catch (QueryException $exception) {
                    $result = $this->recoverCommandReceiptCollision(
                        $exception,
                        $input['command_id'],
                        $actor->id,
                        $fingerprint,
                        fn (): bool => $this->currentActorMatches($user, $actor)
                            && $this->unfreezeRole($user, $projectId, $discipline, $actor->company_id === $project->ownerCompanyId) === $role,
                    );
                }
            },
        );

        if (! $authorization->allowed) {
            return ['status' => 'denied', 'record' => null];
        }

        return $result ?? ['status' => 'denied', 'record' => null];
    }

    /** @return array{ready:bool,missing:list<string>,blockers:list<array{discipline:string,reasons:list<array<string,mixed>>}>,freezeRefs:list<array<string,mixed>>,packages:list<array<string,mixed>>,freezeAllowedDisciplines:list<string>,unfreezeAllowedDisciplines:list<string>}|null */
    public function tenderReadiness(User $user, string $projectId): ?array
    {
        if (! $this->workspaceAccess->currentUserCanReadAllDisciplines($user, $projectId)) {
            return null;
        }

        $readiness = $this->freezes->readiness($projectId);
        $actor = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        $readiness['freezeAllowedDisciplines'] = $actor === null || $project === null
            ? []
            : array_values(array_filter(
                ['architectural', 'structural', 'mep', 'low-current', 'civil'],
                fn (string $discipline): bool => $this->freezeRole(
                    $user,
                    $projectId,
                    $discipline,
                    $actor->company_id === $project->ownerCompanyId,
                ) !== null,
            ));
        $readiness['unfreezeAllowedDisciplines'] = $actor === null || $project === null
            ? []
            : array_values(array_filter(
                ['architectural', 'structural', 'mep', 'low-current', 'civil'],
                fn (string $discipline): bool => $this->unfreezeRole(
                    $user,
                    $projectId,
                    $discipline,
                    $actor->company_id === $project->ownerCompanyId,
                ) !== null,
            ));

        return $readiness;
    }

    private function freezeRole(User $user, string $projectId, string $discipline, bool $isOwner): ?string
    {
        $role = $isOwner ? self::OWNER_CEO : self::CONSULTANT_DIRECTOR;
        $appointment = $isOwner ? AppointmentRequirement::None : AppointmentRequirement::Design;

        return $this->authority->roleForProjectAction(
            $user,
            'design.discipline.freeze',
            $projectId,
            $appointment,
            [$role],
            phase: 'Design',
            designDisciplines: [$discipline],
        ) === $role ? $role : null;
    }

    private function unfreezeRole(User $user, string $projectId, string $discipline, bool $isOwner): ?string
    {
        if (! $isOwner) {
            return null;
        }

        return $this->authority->roleForProjectAction(
            $user,
            'design.discipline.unfreeze',
            $projectId,
            AppointmentRequirement::None,
            [self::OWNER_CEO],
            phase: 'Design',
            designDisciplines: [$discipline],
        ) === self::OWNER_CEO ? self::OWNER_CEO : null;
    }

    private function currentActorMatches(User $user, CustomerAccount $expected): bool
    {
        $current = $this->authority->customerAccountFor($user);

        return $current !== null && $current->id === $expected->id && $current->company_id === $expected->company_id;
    }

    /** @param array{fingerprint:string,actor_id:string,result:array<string,mixed>} $command
     * @return array{status:string,record:array<string,mixed>|null}
     */
    private function commandResult(array $command, string $actorId, string $fingerprint): array
    {
        return $command['actor_id'] === $actorId && hash_equals($command['fingerprint'], $fingerprint)
            ? ['status' => 'replayed', 'record' => $command['result']]
            : ['status' => 'retry-conflict', 'record' => null];
    }

    /** @return array{status:string,record:array<string,mixed>|null} */
    private function recoverCommandReceiptCollision(
        QueryException $exception,
        string $commandId,
        string $actorId,
        string $fingerprint,
        Closure $currentPolicyAllows,
    ): array
    {
        if (! in_array((string) $exception->getCode(), ['23000', '23505'], true)) {
            throw $exception;
        }

        if (! $currentPolicyAllows()) {
            return ['status' => 'denied', 'record' => null];
        }

        $command = $this->freezes->command($commandId);
        if ($command === null) {
            throw $exception;
        }

        return $this->commandResult($command, $actorId, $fingerprint);
    }
}
