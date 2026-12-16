<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Models\DesignDrawing;
use App\Modules\Design\Services\DesignDrawingManagement;
use App\Modules\Design\Services\DesignDrawingSheetDetails;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Owner decision 16 Dec 2026: edit a drawing; delete it with the consultant project director's approval. */
final class DesignDrawingManagementController extends Controller
{
    public function __construct(private readonly DesignDrawingManagement $management) {}

    public function show(Request $request, string $projectId, string $drawingId): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $outcome = $this->management->view($user, $projectId, $drawingId);

        return $outcome['status'] === 'ok'
            ? $this->data($outcome['view'] ?? [])
            : $this->error('DRAWING_NOT_FOUND', 'The drawing is unavailable or inaccessible.', 404);
    }

    public function pending(Request $request, string $projectId): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        return $this->data(['requests' => $this->management->pendingRemovals($user, $projectId)]);
    }

    public function update(Request $request, string $projectId, string $drawingId): JsonResponse
    {
        $fields = ['expected_record_version', 'drawing_number', 'title', 'drawing_type', ...DesignDrawingSheetDetails::FIELDS];
        $unknownKeys = array_diff(array_keys($request->all()), $fields);
        $validated = $request->validate([
            'expected_record_version' => ['required', 'integer', 'min:1'],
            'drawing_number' => ['required', 'string', 'max:128'],
            'title' => ['required', 'string', 'max:255'],
            'drawing_type' => ['required', 'string', 'max:128'],
            ...DesignDrawingSheetDetails::rules(),
        ]);
        if ($unknownKeys !== [] || trim($validated['drawing_number']) === '' || trim($validated['title']) === '' || trim($validated['drawing_type']) === '') {
            return $this->error('INVALID_REQUEST', 'The drawing details are invalid.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $this->management->edit($user, $projectId, $drawingId, (int) $validated['expected_record_version'], [
            'drawing_number' => trim($validated['drawing_number']),
            'title' => trim($validated['title']),
            'drawing_type' => trim($validated['drawing_type']),
            ...DesignDrawingSheetDetails::fromInput($validated),
        ]);

        return $this->outcome($outcome);
    }

    public function requestRemoval(Request $request, string $projectId, string $drawingId): JsonResponse
    {
        $unknownKeys = array_diff(array_keys($request->all()), ['expected_record_version', 'reason']);
        $validated = $request->validate([
            'expected_record_version' => ['required', 'integer', 'min:1'],
            'reason' => ['required', 'string', 'max:500'],
        ]);
        if ($unknownKeys !== [] || trim($validated['reason']) === '') {
            return $this->error('INVALID_REQUEST', 'A reason is required.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        return $this->outcome($this->management->requestRemoval(
            $user, $projectId, $drawingId, (int) $validated['expected_record_version'], trim($validated['reason']),
        ));
    }

    public function decideRemoval(Request $request, string $projectId, string $drawingId): JsonResponse
    {
        $unknownKeys = array_diff(array_keys($request->all()), ['expected_record_version', 'decision']);
        $validated = $request->validate([
            'expected_record_version' => ['required', 'integer', 'min:1'],
            'decision' => ['required', 'string', 'in:approve,reject'],
        ]);
        if ($unknownKeys !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown request fields are not accepted.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        return $this->outcome($this->management->decideRemoval(
            $user, $projectId, $drawingId, (int) $validated['expected_record_version'], $validated['decision'] === 'approve',
        ));
    }

    /** @param array{status: string, drawing?: DesignDrawing} $outcome */
    private function outcome(array $outcome): JsonResponse
    {
        $drawing = $outcome['drawing'] ?? null;

        return match ($outcome['status']) {
            'updated', 'unchanged', 'requested', 'rejected', 'removed' => $drawing === null
                ? $this->error('SOURCE_UNAVAILABLE', 'The drawing result is unavailable.', 503)
                : $this->data([...$this->management->present($drawing), 'outcome' => $outcome['status']]),
            'stale' => $this->error('STALE_RECORD_VERSION', 'The drawing changed since it was read. Reload and try again.', 409),
            'duplicate' => $this->error('DRAWING_NUMBER_ALREADY_EXISTS', 'Another drawing in this project already uses this number.', 409),
            'approved' => $this->error('DRAWING_APPROVED', 'A drawing with an approved revision cannot be changed or deleted.', 409),
            'transmitted' => $this->error('DRAWING_TRANSMITTED', 'A drawing sent in a transmittal cannot be deleted.', 409),
            'frozen' => $this->error('DISCIPLINE_FROZEN', 'A frozen discipline cannot change its drawings.', 409),
            'no-request' => $this->error('NO_REMOVAL_REQUEST', 'There is no delete request for this drawing.', 409),
            'forbidden' => $this->error('FORBIDDEN', 'Your project access does not allow this.', 403),
            default => $this->error('DRAWING_NOT_FOUND', 'The drawing is unavailable or inaccessible.', 404),
        };
    }

    /** @param array<string, mixed> $data */
    private function data(array $data): JsonResponse
    {
        return response()->json([
            'data' => $data,
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ]);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => false],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], $status);
    }
}
