<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Models\DesignDrawing;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineAssignmentRepository;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineFreezeRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The designer records or corrects a drawing's optional sheet details (owner decision 10 Dec 2026).
 * Same authority as registering the drawing: the design register permission and an active assignment
 * to the drawing's discipline. A frozen discipline refuses changes. Saving the same values again is a no-op.
 */
final readonly class UpdateDesignDrawingSheetDetails
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignDrawingRepository $drawings,
        private DesignDisciplineAssignmentRepository $assignments,
        private DesignDisciplineFreezeRepository $freezes,
    ) {}

    /**
     * @param  array{scale: string|null, sheet_size: string|null, projection: string|null, cad_reference: string|null}  $details
     * @return array{status: 'updated'|'unchanged'|'not-found'|'forbidden'|'frozen'|'stale', drawing?: DesignDrawing}
     */
    public function update(User $user, string $projectId, string $drawingId, int $expectedRecordVersion, array $details): array
    {
        return DB::transaction(function () use ($user, $projectId, $drawingId, $expectedRecordVersion, $details): array {
            $account = $this->authority->customerAccountFor($user);
            $drawing = $this->drawings->findForProjectForUpdate($projectId, $drawingId);
            if ($account === null || $drawing === null || ! $this->authority->canPerformProjectAction(
                $user,
                'design.drawing.register',
                $projectId,
                AppointmentRequirement::Design,
                phase: 'Design',
                designDisciplines: [(string) $drawing->discipline],
            )) {
                return ['status' => 'not-found'];
            }
            if (! $this->assignments->isActiveFor($projectId, $account->id, (string) $drawing->discipline)) {
                return ['status' => 'forbidden'];
            }

            $before = DesignDrawingSheetDetails::of($drawing);
            if ($before === $details) {
                return ['status' => 'unchanged', 'drawing' => $drawing];
            }
            if ((int) $drawing->record_version !== $expectedRecordVersion) {
                return ['status' => 'stale', 'drawing' => $drawing];
            }
            if ($this->freezes->isFrozenForUpdate($projectId, (string) $drawing->discipline)) {
                return ['status' => 'frozen'];
            }

            $drawing->forceFill([...$details, 'record_version' => (int) $drawing->record_version + 1])->save();

            $occurredAt = now();
            DB::table('design_audits')->insert([
                'id' => (string) Str::uuid(),
                'action' => 'design.drawing.sheet-details.update',
                'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id,
                'project_id' => $projectId,
                'record_id' => $drawing->id,
                'metadata' => json_encode([
                    'discipline' => $drawing->discipline,
                    'drawing_number' => $drawing->drawing_number,
                    'record_version' => (int) $drawing->record_version,
                    'before' => $before,
                    'after' => $details,
                ], JSON_THROW_ON_ERROR),
                'occurred_at' => $occurredAt,
                'created_at' => $occurredAt,
            ]);

            return ['status' => 'updated', 'drawing' => $drawing];
        });
    }
}
