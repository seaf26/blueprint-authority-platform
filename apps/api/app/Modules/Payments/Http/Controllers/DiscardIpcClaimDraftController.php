<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\DiscardIpcClaimDraft;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class DiscardIpcClaimDraftController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $workItemId, DiscardIpcClaimDraft $discard): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contractor payment authority is required.', 403);
        }
        $body = $request->all();
        $keys = array_keys($body);
        sort($keys);
        $commandId = $request->header('Idempotency-Key');
        if ($keys !== ['expectedVersion'] || Validator::make($body, ['expectedVersion' => ['required', 'integer', 'min:1']])->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128) {
            return $this->error('VALIDATION_FAILED', 'The request body or Idempotency-Key is invalid.', 400);
        }
        $result = $discard->execute($user, ['contract_id' => $contractId, 'work_item_id' => $workItemId, 'expected_version' => (int) $body['expectedVersion'], 'command_id' => $commandId]);

        return match ($result['status']) {
            'discarded' => response()->json(['data' => $result['result']], 200),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Contractor Site Engineer grant is required.', 403),
            'version-conflict', 'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The draft, Contract, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Contractor payment draft is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
