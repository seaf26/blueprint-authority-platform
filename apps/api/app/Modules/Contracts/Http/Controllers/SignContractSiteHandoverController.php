<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Contracts\Services\RecordContractSiteHandover;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class SignContractSiteHandoverController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $handoverId, RecordContractSiteHandover $handover): JsonResponse
    {
        $commandId = $request->header('Idempotency-Key');
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        if (! is_string($commandId) || strlen($commandId) < 3 || strlen($commandId) > 128
            || $keys !== ['expected_handover_version']
            || ! is_int($input['expected_handover_version'] ?? null) || $input['expected_handover_version'] < 1) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST', 'message' => 'An idempotency key and exact handover version are required.', 'retryable' => false]], 422);
        }

        $result = $handover->sign($request->user(), $contractId, $handoverId, $commandId, $input['expected_handover_version']);

        if ($result['status'] === 'signature-policy-unavailable') {
            return response()->json(['error' => ['code' => 'SIGNATURE_POLICY_UNAVAILABLE', 'message' => 'Handover signatures and Site activation are unavailable until their policy is approved.', 'retryable' => false]], 503);
        }

        if ($result['status'] === 'attachment-required') {
            return response()->json(['error' => ['code' => 'HANDOVER_ATTACHMENT_REQUIRED', 'message' => 'At least one current contract-scoped attachment is required for this handover version.', 'retryable' => false]], 422);
        }

        if (in_array($result['status'], ['committed', 'replayed'], true)) {
            $data = $result['result'];
            $body = [
                'data' => [
                    'result_id' => $data['result_id'],
                    'event_id' => $data['event_id'],
                    'ref' => $data['record_ref'],
                    'state' => $data['state'],
                    'missing_roles' => $data['missing_roles'],
                    'site_activation' => $data['site_activation'],
                    'programme_status' => $data['programme_status'],
                ],
                'meta' => ['data_as_of' => now()->toISOString()],
            ];

            return response()->json($body, $result['status'] === 'committed' ? 201 : 200);
        }

        return match ($result['status']) {
            'denied' => response()->json(['error' => ['code' => 'FORBIDDEN', 'message' => 'The current account cannot sign for this handover party.', 'retryable' => false]], 403),
            'inaccessible' => response()->json(['error' => ['code' => 'HANDOVER_NOT_FOUND', 'message' => 'The handover was not found.', 'retryable' => false]], 404),
            'contract-inactive' => response()->json(['error' => ['code' => 'HANDOVER_PRECONDITION_FAILED', 'message' => 'An active contract is required.', 'retryable' => false]], 422),
            'accepted-loa-unavailable' => response()->json(['error' => ['code' => 'ACCEPTED_LOA_UNAVAILABLE', 'message' => 'The exact accepted LOA reference is unavailable.', 'retryable' => false]], 422),
            'stale-contract', 'stale-handover' => response()->json(['error' => ['code' => 'HANDOVER_VERSION_CONFLICT', 'message' => 'The contract or handover version changed. Refresh and retry.', 'retryable' => false]], 409),
            'signature-exists' => response()->json(['error' => ['code' => 'HANDOVER_SIGNATURE_ALREADY_RECORDED', 'message' => 'This party has already signed this exact handover version.', 'retryable' => false]], 409),
            'retry-conflict' => response()->json(['error' => ['code' => 'IDEMPOTENCY_CONFLICT', 'message' => 'The Idempotency-Key was already used for different input.', 'retryable' => false]], 409),
            default => response()->json(['error' => ['code' => 'HANDOVER_UNAVAILABLE', 'message' => 'The handover signature could not be recorded.', 'retryable' => false]], 503),
        };
    }
}
