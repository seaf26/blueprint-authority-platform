<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignConceptApprovalService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class RecordDesignConceptDecisionController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $conceptId, DesignConceptApprovalService $service): JsonResponse
    {
        if (array_diff(array_keys($request->all()), ['command_id', 'business_version', 'file_version_id', 'decision']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $validator = Validator::make($request->all(), [
            'command_id' => ['required', 'uuid'],
            'business_version' => ['required', 'integer', 'min:1', 'max:2147483647'],
            'file_version_id' => ['required', 'uuid'],
            'decision' => ['required', 'in:approved,revise'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $input = $validator->validated();
        $result = $service->decide($user, $projectId, $conceptId, [
            'command_id' => $input['command_id'],
            'business_version' => (int) $input['business_version'],
            'file_version_id' => $input['file_version_id'],
            'decision' => $input['decision'],
        ]);

        return match ($result['status']) {
            'decided' => $this->record($result['record'] ?? null, 201),
            'replayed' => $this->record($result['record'] ?? null, 200),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            'stale' => $this->error('VERSION_CONFLICT', 409),
            'already-decided' => $this->error('ALREADY_DECIDED', 409),
            'inaccessible' => $this->error('CONCEPT_NOT_AVAILABLE', 404),
            default => $this->error('CONCEPT_DECISION_NOT_AVAILABLE', 404),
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
            'error' => ['code' => $code, 'message' => 'The concept decision is unavailable.', 'retryable' => false],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }
}
