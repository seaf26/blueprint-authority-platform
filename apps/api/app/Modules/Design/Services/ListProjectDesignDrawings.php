<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use Carbon\CarbonImmutable;

final readonly class ListProjectDesignDrawings
{
    public function __construct(
        private DesignWorkspaceAccess $access,
        private DesignDrawingRepository $drawings,
    ) {}

    /** @return list<array{id: string, project_id: string, discipline: string, drawing_number: string, title: string, drawing_type: string, scale: string|null, sheet_size: string|null, projection: string|null, cad_reference: string|null, status: string, record_version: int, business_revision: int, registered_at: string}>|null */
    public function forCurrentUser(User $user, string $projectId): ?array
    {
        $visibleDisciplines = $this->access->visibleDisciplinesForCurrentUser($user, $projectId);
        if ($visibleDisciplines === []) {
            return null;
        }

        $items = [];
        foreach ($this->drawings->listForProjectInDisciplines($projectId, $visibleDisciplines) as $drawing) {
            $items[] = [
                'id' => $drawing->id,
                'project_id' => $drawing->project_id,
                'discipline' => $drawing->discipline,
                'drawing_number' => $drawing->drawing_number,
                'title' => $drawing->title,
                'drawing_type' => $drawing->drawing_type,
                ...DesignDrawingSheetDetails::of($drawing),
                'status' => $drawing->status,
                'record_version' => (int) $drawing->record_version,
                'business_revision' => (int) $drawing->business_revision,
                'registered_at' => CarbonImmutable::parse((string) $drawing->getRawOriginal('registered_at'))->toIso8601String(),
            ];
        }

        return $items;
    }
}
