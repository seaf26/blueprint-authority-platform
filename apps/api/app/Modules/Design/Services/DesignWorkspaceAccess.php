<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;

final readonly class DesignWorkspaceAccess
{
    /** @var list<string> */
    private const DESIGN_DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
    ) {}

    public function currentUserCanRead(User $user, string $projectId): bool
    {
        return $this->visibleDisciplinesForCurrentUser($user, $projectId) !== [];
    }

    public function currentUserCanReadAllDisciplines(User $user, string $projectId): bool
    {
        return $this->visibleDisciplinesForCurrentUser($user, $projectId) === self::DESIGN_DISCIPLINES;
    }

    /** @return list<string> */
    public function visibleDisciplinesForCurrentUser(User $user, string $projectId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null) {
            return [];
        }

        $appointment = $project->ownerCompanyId === $account->company_id
            ? AppointmentRequirement::None
            : AppointmentRequirement::Design;
        $visible = [];

        foreach (self::DESIGN_DISCIPLINES as $discipline) {
            if ($this->authority->canPerformProjectAction(
                $user,
                'design.workspace.read',
                $projectId,
                $appointment,
                phase: 'Design',
                designDisciplines: [$discipline],
            )) {
                $visible[] = $discipline;
            }
        }

        return $visible;
    }

    /** @param list<string>|null $designDisciplines */
    public function customerAccountCanRead(string $customerAccountId, string $projectId, ?array $designDisciplines = null): bool
    {
        $account = $this->authority->activeCustomerAccountForId($customerAccountId);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null) {
            return false;
        }

        $appointment = $project->ownerCompanyId === $account->company_id
            ? AppointmentRequirement::None
            : AppointmentRequirement::Design;

        return $this->authority->customerAccountCanPerformProjectAction(
            $customerAccountId,
            'design.workspace.read',
            $projectId,
            $appointment,
            phase: $designDisciplines === null ? null : 'Design',
            designDisciplines: $designDisciplines,
        );
    }
}
