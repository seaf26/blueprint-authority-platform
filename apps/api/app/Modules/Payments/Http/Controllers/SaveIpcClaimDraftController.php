<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\SaveIpcClaimDraft;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SaveIpcClaimDraftController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $workItemId, SaveIpcClaimDraft $save): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contractor payment authority is required.', 403);
        }

        $input = $request->all();
        $provided = array_keys($input);
        sort($provided);
        if ($provided !== ['expectedVersion', 'lines']) {
            return $this->error('VALIDATION_FAILED', 'The request contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($input, [
            'expectedVersion' => ['required', 'integer', 'min:0'],
            'lines' => ['required', 'array', 'min:1', 'max:100'],
            'lines.*' => ['required', 'array:acceptedQuantityId,acceptedQuantityBusinessVersion,claimedQuantity'],
            'lines.*.acceptedQuantityId' => ['required', 'uuid', 'distinct'],
            'lines.*.acceptedQuantityBusinessVersion' => ['required', 'integer', 'min:1'],
            'lines.*.claimedQuantity' => ['required', 'string', 'regex:/^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if ($validator->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128) {
            return $this->error('VALIDATION_FAILED', 'The request body or Idempotency-Key is invalid.', 400);
        }

        $result = $save->execute($user, [
            'contract_id' => $contractId,
            'work_item_id' => $workItemId,
            'expected_version' => (int) $input['expectedVersion'],
            'command_id' => $commandId,
            'lines' => array_map(static fn (array $line): array => [
                'accepted_quantity_id' => $line['acceptedQuantityId'],
                'accepted_quantity_business_version' => (int) $line['acceptedQuantityBusinessVersion'],
                'claimed_quantity' => $line['claimedQuantity'],
            ], array_values($input['lines'])),
        ]);

        return match ($result['status']) {
            'saved' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Contractor Site Engineer grant is required.', 403),
            'version-conflict', 'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The draft, Contract, handover, accepted Site source, or idempotency key changed.', 409),
            'work-item-mismatch' => $this->error('IPC_LINES_MUST_SHARE_WORK_ITEM', 'A draft must use one Contract work item and unit.', 422),
            'quantity-exceeded' => $this->error('CLAIM_QUANTITY_EXCEEDED', 'The draft exceeds the remaining accepted Site quantity.', 422),
            'grade-not-claimable' => $this->error('SITE_GRADE_NOT_CLAIMABLE', 'Only Grade A and Grade B accepted Site quantities can be drafted.', 422),
            default => $this->error('NOT_FOUND', 'The requested Contract payment draft is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
