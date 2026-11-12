<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ClaimSiteInspection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ClaimSiteInspectionController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $inspectionId, ClaimSiteInspection $claim): JsonResponse
    {
        $commandId = $request->header('Idempotency-Key');
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('CONTRACT_NOT_FOUND', 'Contract not found.', 404);
        }
        if (! is_string($commandId) || ! Str::isUuid($commandId) || $request->all() !== []) {
            return $this->error('INVALID_REQUEST', 'An Idempotency-Key and an empty request body are required.', 422);
        }

        $result = $claim->execute($user, $contractId, $inspectionId, ['command_id' => $commandId]);
        if (in_array($result['status'], ['claimed', 'replayed'], true)) {
            return response()->json(['data' => $result['result'], 'meta' => ['data_as_of' => now()->toISOString()]], $result['status'] === 'claimed' ? 201 : 200);
        }

        return match ($result['status']) {
            'denied' => $this->error('FORBIDDEN', 'A current Site Engineer grant and execution appointment are required.', 403),
            'inaccessible' => $this->error('INSPECTION_REQUEST_NOT_FOUND', 'The open inspection request was not found.', 404),
            'already-claimed' => $this->error('INSPECTION_ALREADY_CLAIMED', 'Another engineer has claimed this inspection.', 409),
            'release-required' => $this->error('INSPECTION_RELEASE_REQUIRED', 'The predecessor dispute has no recorded authorized release for this dependent inspection.', 409),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'This Idempotency-Key was already used for a different request.', 409),
            'stale-source' => $this->error('INSPECTION_SOURCE_CHANGED', 'The Contract, handover, or drawing source changed. Refresh the inspection.', 409),
            default => $this->error('INSPECTION_CLAIM_UNAVAILABLE', 'The inspection could not be claimed.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status >= 500]], $status);
    }
}
