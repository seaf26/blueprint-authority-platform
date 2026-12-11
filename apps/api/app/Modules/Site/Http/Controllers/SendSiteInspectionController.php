<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ClaimSiteInspection;
use App\Modules\Site\Services\SiteInspectionQueue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Owner decision 11 Dec 2026: the Resident Engineer sends a new inspection request straight to one site engineer. */
final class SendSiteInspectionController extends Controller
{
    /** The new requests the Resident Engineer may send, each with the engineers who may take it. */
    public function index(Request $request, string $contractId, SiteInspectionQueue $queue): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User || $request->query() !== []) {
            return $this->error('CONTRACT_NOT_FOUND', 'Contract not found.', 404);
        }
        $result = $queue->toSend($user, $contractId);
        if ($result['status'] === 'inaccessible') {
            return $this->error('CONTRACT_NOT_FOUND', 'Contract not found.', 404);
        }

        return response()->json([
            'data' => ['items' => $result['items']],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toISOString()],
        ]);
    }

    public function send(Request $request, string $contractId, string $inspectionId, ClaimSiteInspection $claims): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        $body = $request->json()->all();
        if (! $user instanceof User) {
            return $this->error('CONTRACT_NOT_FOUND', 'Contract not found.', 404);
        }
        if (! is_string($commandId) || ! Str::isUuid($commandId) || array_keys($body) !== ['targetAccountId']
            || ! is_string($body['targetAccountId']) || ! Str::isUuid($body['targetAccountId'])) {
            return $this->error('INVALID_REQUEST', 'An Idempotency-Key and a targetAccountId are required.', 422);
        }

        $result = $claims->send($user, $contractId, $inspectionId, ['command_id' => $commandId, 'target_account_id' => $body['targetAccountId']]);
        if (in_array($result['status'], ['claimed', 'replayed'], true)) {
            return response()->json(['data' => $result['result'], 'meta' => ['data_as_of' => now()->toISOString()]], $result['status'] === 'claimed' ? 201 : 200);
        }

        return match ($result['status']) {
            'denied' => $this->error('FORBIDDEN', 'A current Resident Engineer grant and execution appointment are required.', 403),
            'inaccessible' => $this->error('INSPECTION_REQUEST_NOT_FOUND', 'The open inspection request was not found.', 404),
            'already-claimed' => $this->error('INSPECTION_ALREADY_CLAIMED', 'An engineer has already taken this inspection. Move it instead.', 409),
            'target-unavailable' => $this->error('ASSIGNEE_NOT_AVAILABLE', 'The selected Site Engineer is not currently eligible.', 409),
            'release-required' => $this->error('INSPECTION_RELEASE_REQUIRED', 'The predecessor dispute has no recorded authorized release for this dependent inspection.', 409),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'This Idempotency-Key was already used for a different request.', 409),
            'stale-source' => $this->error('INSPECTION_SOURCE_CHANGED', 'The Contract, handover, or drawing source changed. Refresh the inspection.', 409),
            default => $this->error('INSPECTION_SEND_UNAVAILABLE', 'The inspection could not be sent.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status >= 500]], $status);
    }
}
