<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\RegisterTenderInterest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class RegisterTenderInterestController extends Controller
{
    public function __invoke(Request $request, string $tenderId, RegisterTenderInterest $register): JsonResponse
    {
        $keys = array_keys($request->all());
        sort($keys);
        if (array_diff($keys, ['expected_concurrency_version', 'business_version', 'evidence_file_version_ids']) !== []) {
            return $this->error('INVALID_REQUEST', 'Request contains unsupported fields.', 400);
        }

        $input = $request->validate([
            'expected_concurrency_version' => ['required', 'integer', 'min:1'],
            'business_version' => ['required', 'integer', 'min:1'],
            'evidence_file_version_ids' => ['sometimes', 'array', 'max:0'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_REQUEST', 'A valid Idempotency-Key header is required.', 400);
        }

        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $outcome = $register->execute($user, $tenderId, [
            'command_id' => $commandId,
            'expected_concurrency_version' => (int) $input['expected_concurrency_version'],
            'business_version' => (int) $input['business_version'],
        ]);

        if (in_array($outcome['status'], ['registered', 'replayed'], true)) {
            $result = $outcome['result'] ?? $outcome['record'];

            return response()->json([
                'data' => [
                    'outcome' => $result['outcome'],
                    'result_id' => $result['resultId'],
                    'event_id' => $result['eventId'],
                ],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
            ], 202);
        }

        return match ($outcome['status']) {
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 'Tender not found.', 404),
            'denied' => $this->error('FORBIDDEN', 'Current company authority is required.', 403),
            'stale' => $this->error('VERSION_CONFLICT', 'Tender package changed; refresh before retrying.', 409),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The idempotency key was used with different input.', 409),
            'already-registered' => $this->error('TENDER_GUARD_FAILED', 'This company is already registered for this tender.', 422),
            'blocked' => $this->error('TENDER_GUARD_FAILED', 'Tender registration is not available in this state.', 422),
            default => $this->error('SOURCE_UNAVAILABLE', 'Tender registration could not be completed.', 503),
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
