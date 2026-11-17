<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ReassignSiteInspection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReassignSiteInspectionController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $inspectionId, ReassignSiteInspection $reassign): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        $body = $request->json()->all();
        if (! $user instanceof User) {
            return $this->error('CONTRACT_NOT_FOUND', 'Contract not found.', 404);
        }
        if (! is_string($commandId) || ! Str::isUuid($commandId) || array_diff(array_keys($body), ['targetAccountId', 'recordVersion']) !== []
            || count($body) !== 2 || ! is_string($body['targetAccountId'] ?? null) || ! Str::isUuid($body['targetAccountId'])
            || ! is_int($body['recordVersion'] ?? null) || $body['recordVersion'] < 1) {
            return $this->error('INVALID_REQUEST', 'An Idempotency-Key, targetAccountId and positive recordVersion are required.', 422);
        }

        $result = $reassign->execute($user, $contractId, [
            'command_id' => $commandId, 'inspection_id' => $inspectionId,
            'target_account_id' => $body['targetAccountId'], 'record_version' => $body['recordVersion'],
        ]);
        if (in_array($result['status'], ['reassigned', 'replayed'], true)) {
            return response()->json(['data' => $result['result'], 'meta' => ['data_as_of' => now()->toISOString()]], $result['status'] === 'reassigned' ? 201 : 200);
        }

        return match ($result['status']) {
            'denied' => $this->error('FORBIDDEN', 'A current Resident Engineer grant and execution appointment are required.', 403),
            'inaccessible' => $this->error('INSPECTION_REQUEST_NOT_FOUND', 'The open inspection request was not found.', 404),
            'release-required' => $this->error('INSPECTION_RELEASE_REQUIRED', 'The predecessor dispute has no recorded authorized release for this dependent inspection.', 409),
            'target-unavailable' => $this->error('ASSIGNEE_NOT_AVAILABLE', 'The selected Site Engineer is not currently eligible.', 409),
            'window-expired' => $this->error('INSPECTION_RESPONSE_WINDOW_EXPIRED', 'The current four-hour inspection response window has expired.', 409),
            'window-unavailable' => $this->error('INSPECTION_RESPONSE_WINDOW_UNAVAILABLE', 'The current inspection response window could not be established.', 409),
            'source-changed' => $this->error('INSPECTION_SOURCE_CHANGED', 'The inspection assignment or its current source changed. Refresh and try again.', 409),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'This Idempotency-Key was already used for a different request.', 409),
            default => $this->error('INSPECTION_REASSIGNMENT_UNAVAILABLE', 'The inspection could not be reassigned.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status >= 500]], $status);
    }
}
