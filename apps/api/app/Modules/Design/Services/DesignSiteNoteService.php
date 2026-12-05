<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;

/**
 * Site-attention notes on one exact Design revision, seen from the Design workspace (spec 300, phase 2).
 * Reading follows the drawing's own read access. Adding and withdrawing is for the design discipline
 * engineer here; the Resident Engineer works through the contract's field-drawing screen (Site module).
 * Nothing here gates any workflow on a note.
 */
final readonly class DesignSiteNoteService
{
    public const CATEGORIES = DesignSiteNoteOperations::CATEGORIES;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignWorkspaceAccess $workspaceAccess,
        private DesignSiteNoteOperations $operations,
    ) {}

    /** @return array{can_manage: bool, notes: list<array<string, mixed>>}|null Null hides an unreadable or unknown revision. */
    public function list(User $user, string $projectId, string $drawingId, string $revisionId): ?array
    {
        $context = $this->context($user, $projectId, $drawingId, $revisionId);
        if ($context === null) {
            return null;
        }

        return [
            'can_manage' => $this->canManage($user, $projectId, $context['discipline']),
            'notes' => $this->operations->list($projectId, $revisionId),
        ];
    }

    /**
     * @param  array{command_id: string, category: string, title: string, body: string, anchor: array{x: float, y: float, z: float}|null}  $input
     * @return array{status: 'created'|'replayed'|'not-found'|'forbidden'|'conflict', note?: array<string, mixed>}
     */
    public function create(User $user, string $projectId, string $drawingId, string $revisionId, array $input): array
    {
        $context = $this->context($user, $projectId, $drawingId, $revisionId);
        if ($context === null) {
            return ['status' => 'not-found'];
        }
        if (! $this->canManage($user, $projectId, $context['discipline'])) {
            return ['status' => 'forbidden'];
        }

        return $this->operations->create($context['account'], $projectId, $drawingId, $revisionId, $input);
    }

    /** @return array{status: 'withdrawn'|'replayed'|'not-found'|'forbidden', note?: array<string, mixed>} */
    public function withdraw(User $user, string $projectId, string $drawingId, string $revisionId, string $noteId, string $reason): array
    {
        $context = $this->context($user, $projectId, $drawingId, $revisionId);
        if ($context === null) {
            return ['status' => 'not-found'];
        }
        if (! $this->canManage($user, $projectId, $context['discipline'])) {
            return ['status' => 'forbidden'];
        }

        return $this->operations->withdraw($context['account'], $projectId, $drawingId, $revisionId, $noteId, $reason);
    }

    /** @return array{account: CustomerAccount, discipline: string}|null */
    private function context(User $user, string $projectId, string $drawingId, string $revisionId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $discipline = $this->operations->disciplineOf($projectId, $drawingId, $revisionId);
        if ($account === null || $discipline === null
            || ! $this->workspaceAccess->customerAccountCanRead($account->id, $projectId, [$discipline])) {
            return null;
        }

        return ['account' => $account, 'discipline' => $discipline];
    }

    private function canManage(User $user, string $projectId, string $discipline): bool
    {
        return $this->authority->canPerformProjectAction(
            $user,
            'design.revision.upload',
            $projectId,
            AppointmentRequirement::Design,
            ['consultant-discipline-engineer'],
            phase: 'Design',
            designDisciplines: [$discipline],
        );
    }
}
