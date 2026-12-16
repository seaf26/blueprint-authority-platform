<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Models\DesignDrawing;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineAssignmentRepository;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineFreezeRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Owner decision 16 Dec 2026: editing and deleting design drawings.
 *
 * - Edit: number, title, type, scale and sheet details (never the discipline), only while the drawing has no
 *   approved revision and its discipline is not frozen. The discipline's designer or the consultant project
 *   director may edit. Every change is logged.
 * - Delete: only a drawing with no approved revision that was never sent in a transmittal. The designer asks;
 *   the consultant project director approves or rejects. When the director asks, it is done at once.
 *   Drawings are never erased: a deleted drawing is hidden and kept in the history, and its number is freed.
 */
final readonly class DesignDrawingManagement
{
    private const REGISTER = 'design.drawing.register';

    private const CONFIGURE = 'design.discipline.configure';

    private const DIRECTOR = 'consultant-project-director';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignDrawingRepository $drawings,
        private DesignDisciplineAssignmentRepository $assignments,
        private DesignDisciplineFreezeRepository $freezes,
    ) {}

    /**
     * What the viewer may do with one drawing, for the drawing page.
     *
     * @return array{status: 'ok'|'not-found', view?: array<string, mixed>}
     */
    public function view(User $user, string $projectId, string $drawingId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $drawing = $this->drawings->findForProject($projectId, $drawingId);
        if ($account === null || $drawing === null) {
            return ['status' => 'not-found'];
        }
        $designer = $this->isDesigner($user, $account, $drawing);
        $director = $this->isDirector($user, $drawing);
        if (! $designer && ! $director) {
            return ['status' => 'not-found'];
        }
        $lock = $this->lockReason($projectId, $drawing, false);

        return ['status' => 'ok', 'view' => [
            ...$this->present($drawing),
            'can_edit' => $lock === null,
            'can_request_removal' => $lock === null && $this->removalLock($projectId, $drawing) === null,
            'can_decide_removal' => $director,
            'lock_reason' => $lock ?? $this->removalLock($projectId, $drawing),
        ]];
    }

    /**
     * Delete requests waiting on this project: the director sees all in their disciplines, a designer their own.
     *
     * @return list<array<string, mixed>>
     */
    public function pendingRemovals(User $user, string $projectId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return [];
        }
        $rows = DesignDrawing::query()
            ->where('project_id', $projectId)
            ->whereNull('removed_at')
            ->whereNotNull('removal_requested_at')
            ->orderBy('removal_requested_at')
            ->get();
        $items = [];
        foreach ($rows as $drawing) {
            $director = $this->isDirector($user, $drawing);
            $own = $drawing->removal_requested_by_customer_account_id === $account->id;
            if ($director || $own) {
                $items[] = [...$this->present($drawing), 'can_decide_removal' => $director];
            }
        }

        return $items;
    }

    /**
     * @param  array{drawing_number: string, title: string, drawing_type: string, scale: string|null, sheet_size: string|null, projection: string|null, cad_reference: string|null}  $fields
     * @return array{status: string, drawing?: DesignDrawing}
     */
    public function edit(User $user, string $projectId, string $drawingId, int $expectedRecordVersion, array $fields): array
    {
        return DB::transaction(function () use ($user, $projectId, $drawingId, $expectedRecordVersion, $fields): array {
            $account = $this->authority->customerAccountFor($user);
            $drawing = $this->drawings->findForProjectForUpdate($projectId, $drawingId);
            if ($account === null || $drawing === null) {
                return ['status' => 'not-found'];
            }
            if (! $this->isDesigner($user, $account, $drawing) && ! $this->isDirector($user, $drawing)) {
                return ['status' => 'forbidden'];
            }
            $before = $this->editable($drawing);
            if ($before === $fields) {
                return ['status' => 'unchanged', 'drawing' => $drawing];
            }
            if ((int) $drawing->record_version !== $expectedRecordVersion) {
                return ['status' => 'stale', 'drawing' => $drawing];
            }
            $lock = $this->lockReason($projectId, $drawing, true);
            if ($lock !== null) {
                return ['status' => $lock];
            }
            $normalized = mb_strtoupper($fields['drawing_number']);
            $duplicate = $this->drawings->findByProjectNumber($projectId, $normalized);
            if ($duplicate !== null && $duplicate->id !== $drawing->id) {
                return ['status' => 'duplicate'];
            }

            $drawing->forceFill([
                ...$fields,
                'drawing_number_normalized' => $normalized,
                'record_version' => (int) $drawing->record_version + 1,
            ])->save();
            $this->audit('design.drawing.edit', $account, $projectId, $drawing, ['before' => $before, 'after' => $fields]);

            return ['status' => 'updated', 'drawing' => $drawing];
        });
    }

    /** @return array{status: string, drawing?: DesignDrawing} */
    public function requestRemoval(User $user, string $projectId, string $drawingId, int $expectedRecordVersion, string $reason): array
    {
        return DB::transaction(function () use ($user, $projectId, $drawingId, $expectedRecordVersion, $reason): array {
            $account = $this->authority->customerAccountFor($user);
            $drawing = $this->drawings->findForProjectForUpdate($projectId, $drawingId);
            if ($account === null || $drawing === null) {
                return ['status' => 'not-found'];
            }
            $director = $this->isDirector($user, $drawing);
            if (! $director && ! $this->isDesigner($user, $account, $drawing)) {
                return ['status' => 'forbidden'];
            }
            if ($drawing->removal_requested_at !== null && ! $director) {
                return ['status' => 'requested', 'drawing' => $drawing];
            }
            if ((int) $drawing->record_version !== $expectedRecordVersion) {
                return ['status' => 'stale', 'drawing' => $drawing];
            }
            $lock = $this->lockReason($projectId, $drawing, true) ?? $this->removalLock($projectId, $drawing);
            if ($lock !== null) {
                return ['status' => $lock];
            }

            if ($director) {
                $this->remove($drawing, $account, $reason);
                $this->audit('design.drawing.removal.approve', $account, $projectId, $drawing, ['reason' => $reason, 'direct' => true]);

                return ['status' => 'removed', 'drawing' => $drawing];
            }

            $drawing->forceFill([
                'removal_requested_by_customer_account_id' => $account->id,
                'removal_reason' => $reason,
                'removal_requested_at' => now(),
                'record_version' => (int) $drawing->record_version + 1,
            ])->save();
            $this->audit('design.drawing.removal.request', $account, $projectId, $drawing, ['reason' => $reason]);

            return ['status' => 'requested', 'drawing' => $drawing];
        });
    }

    /** @return array{status: string, drawing?: DesignDrawing} */
    public function decideRemoval(User $user, string $projectId, string $drawingId, int $expectedRecordVersion, bool $approve): array
    {
        return DB::transaction(function () use ($user, $projectId, $drawingId, $expectedRecordVersion, $approve): array {
            $account = $this->authority->customerAccountFor($user);
            $drawing = $this->drawings->findForProjectForUpdate($projectId, $drawingId);
            if ($account === null || $drawing === null) {
                return ['status' => 'not-found'];
            }
            if (! $this->isDirector($user, $drawing)) {
                return ['status' => 'forbidden'];
            }
            if ($drawing->removal_requested_at === null) {
                return ['status' => 'no-request'];
            }
            if ((int) $drawing->record_version !== $expectedRecordVersion) {
                return ['status' => 'stale', 'drawing' => $drawing];
            }
            $reason = (string) $drawing->removal_reason;
            if (! $approve) {
                $requester = $drawing->removal_requested_by_customer_account_id;
                $drawing->forceFill([
                    'removal_requested_by_customer_account_id' => null,
                    'removal_reason' => null,
                    'removal_requested_at' => null,
                    'record_version' => (int) $drawing->record_version + 1,
                ])->save();
                $this->audit('design.drawing.removal.reject', $account, $projectId, $drawing, ['reason' => $reason, 'requested_by' => $requester]);

                return ['status' => 'rejected', 'drawing' => $drawing];
            }
            $lock = $this->lockReason($projectId, $drawing, true) ?? $this->removalLock($projectId, $drawing);
            if ($lock !== null) {
                return ['status' => $lock];
            }
            $this->remove($drawing, $account, $reason);
            $this->audit('design.drawing.removal.approve', $account, $projectId, $drawing, ['reason' => $reason, 'direct' => false]);

            return ['status' => 'removed', 'drawing' => $drawing];
        });
    }

    /** @return array<string, mixed> */
    public function present(DesignDrawing $drawing): array
    {
        $requester = $drawing->removal_requested_by_customer_account_id === null ? null
            : DB::table('customer_accounts')->where('id', $drawing->removal_requested_by_customer_account_id)->value('label');

        return [
            'id' => $drawing->id,
            'project_id' => $drawing->project_id,
            'discipline' => $drawing->discipline,
            ...$this->editable($drawing),
            'status' => $drawing->status,
            'record_version' => (int) $drawing->record_version,
            'removal_request' => $drawing->removal_requested_at === null ? null : [
                'requested_by_label' => $requester,
                'reason' => $drawing->removal_reason,
                'requested_at' => $drawing->removal_requested_at instanceof \DateTimeInterface
                    ? $drawing->removal_requested_at->format(DATE_ATOM)
                    : (string) $drawing->removal_requested_at,
            ],
        ];
    }

    /** @return array{drawing_number: string, title: string, drawing_type: string, scale: string|null, sheet_size: string|null, projection: string|null, cad_reference: string|null} */
    private function editable(DesignDrawing $drawing): array
    {
        return [
            'drawing_number' => (string) $drawing->drawing_number,
            'title' => (string) $drawing->title,
            'drawing_type' => (string) $drawing->drawing_type,
            ...DesignDrawingSheetDetails::of($drawing),
        ];
    }

    private function isDesigner(User $user, CustomerAccount $account, DesignDrawing $drawing): bool
    {
        return $this->authority->canPerformProjectAction(
            $user,
            self::REGISTER,
            (string) $drawing->project_id,
            AppointmentRequirement::Design,
            phase: 'Design',
            designDisciplines: [(string) $drawing->discipline],
        ) && $this->assignments->isActiveFor((string) $drawing->project_id, $account->id, (string) $drawing->discipline);
    }

    private function isDirector(User $user, DesignDrawing $drawing): bool
    {
        return $this->authority->canPerformProjectAction(
            $user,
            self::CONFIGURE,
            (string) $drawing->project_id,
            AppointmentRequirement::Design,
            [self::DIRECTOR],
            phase: 'Design',
            designDisciplines: [(string) $drawing->discipline],
        );
    }

    /** Why the drawing cannot change at all: removed, approved or frozen. */
    private function lockReason(string $projectId, DesignDrawing $drawing, bool $forUpdate): ?string
    {
        if ($drawing->removed_at !== null) {
            return 'removed';
        }
        $approved = DB::table('design_drawing_revisions')
            ->where('project_id', $projectId)
            ->where('drawing_id', $drawing->id)
            ->where('status', 'approved')
            ->exists();
        if ($approved) {
            return 'approved';
        }
        $frozen = $forUpdate
            ? $this->freezes->isFrozenForUpdate($projectId, (string) $drawing->discipline)
            : DB::table('design_project_disciplines')
                ->where('project_id', $projectId)
                ->where('discipline', (string) $drawing->discipline)
                ->value('state') === 'frozen';

        return $frozen ? 'frozen' : null;
    }

    /** A drawing sent in any transmittal stays in the record. */
    private function removalLock(string $projectId, DesignDrawing $drawing): ?string
    {
        $sent = DB::table('design_transmittals')
            ->where('project_id', $projectId)
            ->where('included_revision_snapshot', 'like', '%'.$drawing->id.'%')
            ->exists();

        return $sent ? 'transmitted' : null;
    }

    private function remove(DesignDrawing $drawing, CustomerAccount $account, string $reason): void
    {
        $normalized = mb_substr((string) $drawing->drawing_number_normalized, 0, 80);
        $drawing->forceFill([
            'status' => 'removed',
            'removal_reason' => $reason !== '' ? $reason : $drawing->removal_reason,
            'removed_by_customer_account_id' => $account->id,
            'removed_at' => now(),
            'drawing_number_normalized' => $normalized.'#removed-'.$drawing->id,
            'record_version' => (int) $drawing->record_version + 1,
        ])->save();
    }

    /** @param array<string, mixed> $details */
    private function audit(string $action, CustomerAccount $account, string $projectId, DesignDrawing $drawing, array $details): void
    {
        $occurredAt = now();
        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'project_id' => $projectId,
            'record_id' => $drawing->id,
            'metadata' => json_encode([
                'discipline' => $drawing->discipline,
                'drawing_number' => $drawing->drawing_number,
                'record_version' => (int) $drawing->record_version,
                ...$details,
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
        ]);
    }
}
