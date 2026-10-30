<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\CreateTenderCommitteeClarificationRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CreateTenderCommitteeClarificationRequestController extends Controller
{
    public function __invoke(Request $request, string $tenderId, string $bidId, CreateTenderCommitteeClarificationRequest $service): JsonResponse
    {
        $allowed = ['expected_concurrency_version', 'business_version', 'bid_version', 'recipient', 'content', 'confirm_dispatch', 'response_deadline'];
        if (array_diff(array_keys($request->all()), $allowed) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $input = $request->validate(['expected_concurrency_version' => ['required', 'integer', 'min:1'], 'business_version' => ['required', 'integer', 'min:1'], 'bid_version' => ['required', 'integer', 'min:1'], 'recipient' => ['required', 'email:rfc', 'max:254'], 'content' => ['required', 'string', 'min:1', 'max:10000'], 'confirm_dispatch' => ['required', 'accepted'], 'response_deadline' => ['nullable', 'date']]);
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 422);
        }
        $outcome = $service->execute($user, $tenderId, $bidId, $commandId, $input + ['command_id' => $commandId]);

        return match ($outcome['status']) {
            'accepted' => response()->json(['data' => $outcome['record']], 202), 'replayed' => response()->json(['data' => $outcome['record']], 200), 'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409), 'stale' => $this->error('VERSION_CONFLICT', 409), 'invalid' => $this->error('DISPATCH_CONFIRMATION_REQUIRED', 422), 'recipient-unauthorized' => $this->error('RECIPIENT_UNAUTHORIZED', 422), 'bid-ineligible' => $this->error('BID_INELIGIBLE', 422), 'inaccessible' => $this->error('TENDER_NOT_FOUND', 404), 'denied' => $this->error('FORBIDDEN', 403), default => $this->error('SOURCE_UNAVAILABLE', 503),
        };
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => $status === 409]], $status);
    }
}
