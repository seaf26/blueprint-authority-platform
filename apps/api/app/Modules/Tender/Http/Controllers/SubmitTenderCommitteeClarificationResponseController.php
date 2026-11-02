<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\SubmitTenderCommitteeClarificationResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class SubmitTenderCommitteeClarificationResponseController extends Controller
{
    public function __invoke(Request $request, string $tenderId, string $requestId, SubmitTenderCommitteeClarificationResponse $service): JsonResponse
    {
        if (array_diff(array_keys($request->all()), ['response_text']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only the response text field is accepted.', 422);
        }
        $input = $request->validate(['response_text' => ['required', 'string', 'min:1', 'max:10000']]);
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_REQUEST', 'A valid Idempotency-Key header is required.', 422);
        }

        $outcome = $service->execute($user, $tenderId, $requestId, $commandId, $input);

        return match ($outcome['status']) {
            'submitted' => response()->json(['data' => $outcome['record']], 201),
            'replayed' => response()->json(['data' => $outcome['record']], 200),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The idempotency key was used with different response content.', 409),
            'window-closed' => $this->error('RESPONSE_WINDOW_CLOSED', 'The clarification response deadline has passed.', 409),
            'inaccessible' => $this->error('CLARIFICATION_NOT_FOUND', 'The clarification request is unavailable.', 404),
            'denied' => $this->error('FORBIDDEN', 'The current actor is not permitted to respond.', 403),
            default => $this->error('SOURCE_UNAVAILABLE', 'The clarification response could not be recorded.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409 || $status === 503],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
