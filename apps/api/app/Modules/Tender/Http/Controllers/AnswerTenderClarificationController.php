<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\TenderClarificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AnswerTenderClarificationController extends Controller
{
    public function __invoke(Request $request, string $tenderId, string $clarificationId, TenderClarificationService $service): JsonResponse
    {
        $input = $request->validate([
            'expected_concurrency_version' => ['required', 'integer', 'min:1'],
            'business_version' => ['required', 'integer', 'min:1'],
            'question_version' => ['required', 'integer', 'min:1'],
            'status' => ['required', 'in:OutOfScope,ScopeChangePending,Answered'],
            'answer_text' => ['required', 'string', 'min:1', 'max:10000'],
            'reason' => ['nullable', 'string', 'min:1', 'max:10000', 'required_if:status,OutOfScope'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        $user = $request->user();
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return response()->json(['error' => ['code' => 'INVALID_IDEMPOTENCY_KEY', 'message' => 'A valid Idempotency-Key header is required.', 'retryable' => false]], 422);
        }
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED', 'message' => 'Authentication is required.', 'retryable' => false]], 401);
        }
        $outcome = $service->answer($user, $tenderId, $clarificationId, $input + ['command_id' => $commandId]);

        return match ($outcome['status']) {
            'answered' => response()->json(['data' => $outcome['record']], 202),
            'replayed' => response()->json(['data' => $outcome['record']]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The idempotency key conflicts with the stored clarification response or its source history.', 409),
            'stale' => $this->error('VERSION_CONFLICT', 'The clarification has changed; refresh it before answering.', 409),
            'denied' => $this->error('FORBIDDEN', 'Current appointed Project Director authority is required.', 403),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 'Tender clarification not found.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The clarification answer could not be recorded.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
