<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\TenderClarificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class SubmitTenderClarificationController extends Controller
{
    public function __invoke(Request $request, string $tenderId, TenderClarificationService $service): JsonResponse
    {
        $input = $request->validate([
            'expected_concurrency_version' => ['required', 'integer', 'min:1'],
            'business_version' => ['required', 'integer', 'min:1'],
            'source_file_version_id' => ['required', 'uuid'],
            'question_text' => ['required', 'string', 'min:1', 'max:10000'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        $user = $request->user();
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return response()->json(['error' => ['code' => 'INVALID_IDEMPOTENCY_KEY', 'message' => 'A valid Idempotency-Key header is required.', 'retryable' => false]], 422);
        }
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED', 'message' => 'Authentication is required.', 'retryable' => false]], 401);
        }
        $outcome = $service->ask($user, $tenderId, $input + ['command_id' => $commandId]);

        return match ($outcome['status']) {
            'submitted' => response()->json(['data' => $outcome['record']], 201),
            'replayed' => response()->json(['data' => $outcome['record']]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The idempotency key conflicts with the stored clarification result or its source history.', 409),
            'window-closed' => $this->error('CLARIFICATION_WINDOW_CLOSED', 'The Tender clarification window is not open.', 422),
            'denied' => $this->error('FORBIDDEN', 'Current Tender clarification authority is required.', 403),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 'Tender not found.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The clarification could not be recorded.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
