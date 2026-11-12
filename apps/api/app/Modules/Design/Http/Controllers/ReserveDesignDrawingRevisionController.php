<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDrawingRevisionOutcome;
use App\Modules\Design\Services\DesignDrawingRevisionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReserveDesignDrawingRevisionController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $drawingId, DesignDrawingRevisionService $service): JsonResponse
    {
        $allowedKeys = ['command_id', 'revision_code', 'supersedes_revision_id'];
        $unknownKeys = array_diff(array_keys($request->all()), $allowedKeys);
        $input = $request->validate([
            'command_id' => ['required', 'uuid'],
            'revision_code' => ['required', 'string', 'min:1', 'max:64', 'regex:/\S/'],
            'supersedes_revision_id' => ['sometimes', 'nullable', 'uuid'],
        ]);
        if ($unknownKeys !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown request fields are not accepted.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $service->reserve($user, $projectId, $drawingId, $input);

        return match ($outcome->status) {
            'created' => $this->record($outcome, 201),
            'replayed' => $this->record($outcome, 200),
            'duplicate' => $this->error('REVISION_CODE_ALREADY_EXISTS', 'This drawing revision code is already reserved or recorded.', 409, [
                'existing_revision_id' => $outcome->record['revision_id'] ?? null,
            ]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was already used with different input.', 409),
            'forbidden' => $this->error('DISCIPLINE_ASSIGNMENT_REQUIRED', 'An active assignment to this project discipline is required.', 403),
            'frozen' => $this->error('DISCIPLINE_FROZEN', 'A frozen discipline cannot accept new revisions.', 409),
            'superseded' => $this->error('REVISION_ALREADY_SUPERSEDED', 'The selected predecessor is already superseded or reserved for supersession.', 409),
            default => $this->error('PROJECT_NOT_FOUND', 'The project or drawing is unavailable or inaccessible.', 404),
        };
    }

    private function record(DesignDrawingRevisionOutcome $outcome, int $status): JsonResponse
    {
        return response()->json(['data' => $outcome->record, 'meta' => $this->meta()], $status);
    }

    /** @param array<string, mixed> $details */
    private function error(string $code, string $message, int $status, array $details = []): JsonResponse
    {
        return response()->json(['error' => array_merge(['code' => $code, 'message' => $message, 'retryable' => false], $details), 'meta' => $this->meta()], $status);
    }

    /** @return array<string, mixed> */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }
}
