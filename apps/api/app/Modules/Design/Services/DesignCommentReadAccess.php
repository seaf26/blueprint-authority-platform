<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;

final readonly class DesignCommentReadAccess
{
    /** @var list<string> */
    private const DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignWorkspaceAccess $workspaceAccess,
    ) {}

    /** @return list<string> */
    public function visibleDisciplines(User $user, string $projectId): array
    {
        return $this->workspaceAccess->visibleDisciplinesForCurrentUser($user, $projectId);
    }

    /** @param array<string,mixed> $comment
     * @return list<string>
     */
    public function viewerActions(User $user, string $projectId, array $comment): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return [];
        }

        $actions = [];
        if ($comment['assigned_engineer_customer_account_id'] === $account->id) {
            if (in_array($comment['state'], ['open', 'in-progress', 'disputed'], true)) {
                foreach (['design.comment.respond', 'design.comment.resolve'] as $action) {
                    if ($this->engineerCan($user, $projectId, $comment, $action)) {
                        $actions[] = $action;
                    }
                }
            }
        }
        if ($comment['assigned_reviewer_customer_account_id'] === $account->id
            && $comment['assigned_engineer_customer_account_id'] !== $account->id
            && $comment['state'] === 'resolved') {
            foreach (['design.comment.close', 'design.comment.dispute'] as $action) {
                if ($this->reviewerCan($user, $projectId, $comment, $action)) {
                    $actions[] = $action;
                }
            }
        }

        return $actions;
    }

    /** @param array<string,mixed> $comment */
    public function canRead(User $user, string $projectId, array $comment): bool
    {
        if (in_array($comment['discipline'], $this->visibleDisciplines($user, $projectId), true)) {
            return true;
        }
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return false;
        }

        return ($comment['assigned_engineer_customer_account_id'] === $account->id
                && ($this->engineerCan($user, $projectId, $comment, 'design.comment.respond')
                    || $this->engineerCan($user, $projectId, $comment, 'design.comment.resolve')))
            || ($comment['assigned_reviewer_customer_account_id'] === $account->id
                && $comment['assigned_engineer_customer_account_id'] !== $account->id
                && ($this->reviewerCan($user, $projectId, $comment, 'design.comment.raise')
                    || $this->reviewerCan($user, $projectId, $comment, 'design.comment.close')
                    || $this->reviewerCan($user, $projectId, $comment, 'design.comment.dispute')));
    }

    public function canAccessProject(User $user, string $projectId): bool
    {
        if ($this->visibleDisciplines($user, $projectId) !== []) {
            return true;
        }

        foreach (self::DISCIPLINES as $discipline) {
            foreach ([
                ['design.comment.respond', AppointmentRequirement::Design, 'consultant-discipline-engineer'],
                ['design.comment.resolve', AppointmentRequirement::Design, 'consultant-discipline-engineer'],
                ['design.comment.close', AppointmentRequirement::None, 'owner-technical-reviewer'],
                ['design.comment.dispute', AppointmentRequirement::None, 'owner-technical-reviewer'],
            ] as [$action, $appointment, $role]) {
                if ($this->canPerform($user, $action, $projectId, $appointment, $role, $discipline)) {
                    return true;
                }
            }
        }

        return false;
    }

    private function canPerform(
        User $user,
        string $action,
        string $projectId,
        AppointmentRequirement $appointment,
        string $role,
        string $discipline,
    ): bool {
        return $this->authority->canPerformProjectAction(
            $user,
            $action,
            $projectId,
            $appointment,
            [$role],
            phase: 'Design',
            designDisciplines: [$discipline],
        );
    }

    /** @param array<string,mixed> $comment */
    private function engineerCan(User $user, string $projectId, array $comment, string $action): bool
    {
        return $this->canPerform(
            $user,
            $action,
            $projectId,
            AppointmentRequirement::Design,
            'consultant-discipline-engineer',
            $comment['discipline'],
        );
    }

    /** @param array<string,mixed> $comment */
    private function reviewerCan(User $user, string $projectId, array $comment, string $action): bool
    {
        return $this->canPerform(
            $user,
            $action,
            $projectId,
            AppointmentRequirement::None,
            'owner-technical-reviewer',
            $comment['discipline'],
        );
    }
}
