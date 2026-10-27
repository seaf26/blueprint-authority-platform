<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use Carbon\CarbonImmutable;

final readonly class ListDesignDrawingRevisions
{
    public function __construct(
        private DesignWorkspaceAccess $access,
        private DesignDrawingRepository $drawings,
        private DesignDrawingRevisionRepository $revisions,
    ) {}

    /** @return array{project_id: string, drawing_id: string, revisions: list<array<string, mixed>>}|null */
    public function forCurrentUser(User $user, string $projectId, string $drawingId): ?array
    {
        $drawing = $this->drawings->findForProject($projectId, $drawingId);
        if ($drawing === null) {
            return null;
        }

        if (! in_array($drawing->discipline, $this->access->visibleDisciplinesForCurrentUser($user, $projectId), true)) {
            return null;
        }

        $items = [];
        foreach ($this->revisions->listOpenReservations($projectId, $drawingId) as $reservation) {
            $items[] = [
                'revision_id' => $reservation->id,
                'drawing_id' => $reservation->drawing_id,
                'revision_code' => $reservation->revision_code,
                'status' => 'awaiting_evidence',
                'file_version_id' => null,
                'evidence_uploader_actor_id' => null,
                'evidence_uploaded_at' => null,
                'record_version' => (int) $reservation->record_version,
                'business_version' => 1,
                'created_at' => CarbonImmutable::parse((string) $reservation->getRawOriginal('reserved_at'))->toIso8601String(),
            ];
        }

        foreach ($this->revisions->listForDrawing($projectId, $drawingId) as $revision) {
            $items[] = [
                'revision_id' => $revision->id,
                'drawing_id' => $revision->drawing_id,
                'revision_code' => $revision->revision_code,
                'status' => $revision->status,
                'file_version_id' => $revision->file_version_id,
                'evidence_uploader_actor_id' => $revision->evidence_uploader_actor_id,
                'evidence_uploaded_at' => $revision->getRawOriginal('evidence_uploaded_at') === null
                    ? null
                    : CarbonImmutable::parse((string) $revision->getRawOriginal('evidence_uploaded_at'))->toIso8601String(),
                'record_version' => (int) $revision->record_version,
                'business_version' => (int) $revision->business_revision,
                'created_at' => CarbonImmutable::parse((string) $revision->getRawOriginal('recorded_at'))->toIso8601String(),
            ];
        }

        usort($items, static fn (array $left, array $right): int => strcmp($left['created_at'], $right['created_at']) ?: strcmp($left['revision_id'], $right['revision_id']));

        return ['project_id' => $projectId, 'drawing_id' => $drawingId, 'revisions' => $items];
    }
}
