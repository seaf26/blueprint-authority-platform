<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ExtendTenderDeadline;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ExtendTenderDeadlineController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ExtendTenderDeadline $service): JsonResponse
    {
        if (array_diff(array_keys($request->all()), ['expected_concurrency_version', 'business_version', 'deadline_at', 'reason']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $input = $request->validate([
            'expected_concurrency_version' => ['required', 'integer', 'min:1'],
            'business_version' => ['required', 'integer', 'min:1'],
            'deadline_at' => ['required', 'date'],
            'reason' => ['required', 'string', 'min:1', 'max:1000'],
        ]);
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 422);
        }
        $outcome = $service->execute($user, $tenderId, $input + ['command_id' => $commandId]);

        return match ($outcome['status']) {
            'extended' => response()->json(['data' => $outcome['record']], 201),
            'replayed' => response()->json(['data' => $outcome['record']]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            'stale' => $this->error('VERSION_CONFLICT', 409),
            'deadline-invalid' => $this->error('TENDER_DEADLINE_INVALID', 422),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 404),
            'denied' => $this->error('FORBIDDEN', 403),
            default => $this->error('SOURCE_UNAVAILABLE', 503),
        };
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => $status === 409]], $status);
    }
}
