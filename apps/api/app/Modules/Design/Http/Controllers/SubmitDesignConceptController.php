<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignConceptApprovalService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Validator;

final class SubmitDesignConceptController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignConceptApprovalService $service): JsonResponse
    {
        if (array_diff(array_keys($request->all()), ['command_id', 'file']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $validator = Validator::make($request->all(), [
            'command_id' => ['required', 'uuid'],
            'file' => ['required', 'file'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $service->submit($user, $projectId, (string) $request->input('command_id'), $request->file('file'));

        return match ($result['status']) {
            'created' => $this->record($result['record'] ?? null, 201),
            'replayed' => $this->record($result['record'] ?? null, 200),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            'unavailable' => $this->error('SOURCE_UNAVAILABLE', 503),
            default => $this->error('CONCEPT_SUBMISSION_NOT_AVAILABLE', 404),
        };
    }

    /** @param array<string,mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        if ($record === null) {
            return $this->error('SOURCE_UNAVAILABLE', 503);
        }

        return response()->json([
            'data' => $record,
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => 'The concept submission is unavailable.', 'retryable' => false],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }
}
