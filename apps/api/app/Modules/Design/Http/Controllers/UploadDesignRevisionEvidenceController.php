<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDrawingRevisionOutcome;
use App\Modules\Design\Services\DesignDrawingRevisionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

final class UploadDesignRevisionEvidenceController extends Controller
{
    public function __invoke(
        Request $request,
        string $projectId,
        string $drawingId,
        string $revisionId,
        DesignDrawingRevisionService $service,
    ): JsonResponse {
        $allowedKeys = ['command_id', 'file'];
        $providedKeys = array_merge(array_keys($request->input()), array_keys($request->allFiles()));
        $unknownKeys = array_diff($providedKeys, $allowedKeys);
        $input = $request->validate([
            'command_id' => ['required', 'uuid'],
            'file' => ['required', 'file'],
        ]);
        if ($unknownKeys !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown request fields are not accepted.', 422);
        }

        $user = $request->user();
        $file = $request->file('file');
        if (! $user instanceof User || ! $file instanceof UploadedFile) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $service->uploadEvidenceFile(
            $user,
            $projectId,
            $drawingId,
            $revisionId,
            $input['command_id'],
            $file,
        );

        return match ($outcome->status) {
            'created' => $this->record($outcome, 201),
            'replayed' => $this->record($outcome, 200),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was already used with different input.', 409),
            'frozen' => $this->error('DISCIPLINE_FROZEN', 'Evidence cannot be uploaded after the discipline is frozen.', 409),
            'forbidden' => $this->error('DISCIPLINE_ASSIGNMENT_REQUIRED', 'An active assignment to this project discipline is required.', 403),
            default => $this->error('REVISION_NOT_FOUND', 'The project, drawing, or revision reservation is unavailable or inaccessible.', 404),
        };
    }

    private function record(DesignDrawingRevisionOutcome $outcome, int $status): JsonResponse
    {
        return response()->json(['data' => $outcome->record, 'meta' => $this->meta()], $status);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => false],
            'meta' => $this->meta(),
        ], $status);
    }

    /** @return array{correlation_id:string,data_as_of:string,source_version:int} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }
}
