<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Models\DesignDrawing;
use App\Modules\Design\Services\DesignDrawingSheetDetails;
use App\Modules\Design\Services\UpdateDesignDrawingSheetDetails;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class UpdateDesignDrawingSheetDetailsController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $drawingId, UpdateDesignDrawingSheetDetails $update): JsonResponse
    {
        $unknownKeys = array_diff(array_keys($request->all()), ['expected_record_version', ...DesignDrawingSheetDetails::FIELDS]);
        $validated = $request->validate([
            'expected_record_version' => ['required', 'integer', 'min:1'],
            ...DesignDrawingSheetDetails::rules(),
        ]);
        if ($unknownKeys !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown request fields are not accepted.', 422);
        }

        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $update->update(
            $user,
            $projectId,
            $drawingId,
            (int) $validated['expected_record_version'],
            DesignDrawingSheetDetails::fromInput($validated),
        );

        return match ($outcome['status']) {
            'updated', 'unchanged' => $this->drawing($outcome['drawing'] ?? null),
            'stale' => $this->error('STALE_RECORD_VERSION', 'The drawing changed since it was read. Reload and try again.', 409, [
                'current_record_version' => (int) ($outcome['drawing']->record_version ?? 0),
            ]),
            'forbidden' => $this->error('DISCIPLINE_ASSIGNMENT_REQUIRED', 'An active assignment to this project discipline is required.', 403),
            'frozen' => $this->error('DISCIPLINE_FROZEN', 'A frozen discipline cannot change its drawings.', 409),
            default => $this->error('DRAWING_NOT_FOUND', 'The drawing is unavailable or inaccessible.', 404),
        };
    }

    private function drawing(?DesignDrawing $drawing): JsonResponse
    {
        if ($drawing === null) {
            return $this->error('SOURCE_UNAVAILABLE', 'The drawing result is unavailable.', 503);
        }

        return response()->json([
            'data' => [
                'id' => $drawing->id,
                'project_id' => $drawing->project_id,
                'discipline' => $drawing->discipline,
                'drawing_number' => $drawing->drawing_number,
                ...DesignDrawingSheetDetails::of($drawing),
                'record_version' => (int) $drawing->record_version,
            ],
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => now()->toIso8601String(),
                'source_version' => (int) $drawing->record_version,
            ],
        ]);
    }

    /** @param array<string, mixed> $details */
    private function error(string $code, string $message, int $status, array $details = []): JsonResponse
    {
        return response()->json([
            'error' => array_merge(['code' => $code, 'message' => $message, 'retryable' => false], $details),
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], $status);
    }
}
