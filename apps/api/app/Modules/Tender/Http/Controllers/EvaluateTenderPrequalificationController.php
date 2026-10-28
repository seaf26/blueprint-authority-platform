<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\EvaluateTenderPrequalification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class EvaluateTenderPrequalificationController extends Controller
{
    public function __invoke(Request $request, string $tenderId, EvaluateTenderPrequalification $evaluation): JsonResponse
    {
        $allowed = [
            'expected_concurrency_version', 'business_version', 'attempt_id', 'attempt_version',
            'criteria_id', 'criteria_version', 'decision', 'score', 'reason',
        ];
        if (array_diff(array_keys($request->all()), $allowed) !== []) {
            return $this->error('INVALID_REQUEST', 'Request contains unsupported fields.', 400);
        }
        $input = $request->validate([
            'expected_concurrency_version' => ['required', 'integer', 'min:1'],
            'business_version' => ['required', 'integer', 'min:1'],
            'attempt_id' => ['required', 'uuid'],
            'attempt_version' => ['required', 'integer', 'min:1'],
            'criteria_id' => ['required', 'uuid'],
            'criteria_version' => ['required', 'integer', 'min:1'],
            'decision' => ['required', 'in:Pass,Fail'],
            'score' => ['required', 'integer', 'min:0'],
            'reason' => ['required_if:decision,Fail', 'nullable', 'string', 'min:1'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_REQUEST', 'A valid Idempotency-Key header is required.', 400);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $evaluation->execute($user, $tenderId, $commandId, $input);

        return match ($outcome['status']) {
            'committed', 'replayed' => response()->json([
                'data' => $outcome['result'] ?? [],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
            ], 202),
            'denied' => $this->error('FORBIDDEN', 'Current Owner Tender evaluator authority is required.', 403),
            'inaccessible' => $this->error('TENDER_ATTEMPT_NOT_FOUND', 'Submitted Tender attempt not found.', 404),
            'stale-version', 'stale-attempt' => $this->error('VERSION_CONFLICT', 'The Tender, registration, or attempt changed; reload current data before retrying.', 409),
            'already-decided' => $this->error('TENDER_ATTEMPT_ALREADY_DECIDED', 'This immutable attempt already has a recorded decision.', 409),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The idempotency key was used with different input.', 409),
            'criteria-unavailable' => $this->error('TENDER_CRITERIA_VERSION_UNAVAILABLE', 'The exact active central criteria standard is unavailable.', 422),
            default => $this->error('TENDER_EVALUATION_SOURCE_UNAVAILABLE', 'Tender evaluation data is unavailable.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
