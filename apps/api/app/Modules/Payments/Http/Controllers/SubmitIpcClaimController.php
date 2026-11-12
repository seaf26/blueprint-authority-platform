<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\SubmitIpcClaim;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SubmitIpcClaimController extends Controller
{
    public function __invoke(Request $request, string $contractId, SubmitIpcClaim $submit): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contractor payment authority is required.', 403);
        }

        $input = $request->all();
        $provided = array_keys($input);
        sort($provided);
        $linkedDraft = $provided === ['draftBusinessVersion', 'draftId', 'lines'];
        $revisionWithDraft = $provided === ['draftBusinessVersion', 'draftId', 'expectedRevisionBusinessVersion', 'lines', 'revisesClaimId'];
        if (! $linkedDraft && ! $revisionWithDraft) {
            return $this->error('VALIDATION_FAILED', 'The request contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($input, [
            'lines' => ['required', 'array', 'min:1', 'max:100'],
            'lines.*' => ['required', 'array:acceptedQuantityId,acceptedQuantityBusinessVersion,claimedQuantity'],
            'lines.*.acceptedQuantityId' => ['required', 'uuid', 'distinct'],
            'lines.*.acceptedQuantityBusinessVersion' => ['required', 'integer', 'min:1'],
            'lines.*.claimedQuantity' => ['required', 'string', 'regex:/^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/'],
            'draftId' => [$linkedDraft || $revisionWithDraft ? 'required' : 'prohibited', 'uuid'],
            'draftBusinessVersion' => [$linkedDraft || $revisionWithDraft ? 'required' : 'prohibited', 'integer', 'min:1'],
            'revisesClaimId' => [$revisionWithDraft ? 'required' : 'prohibited', 'uuid'],
            'expectedRevisionBusinessVersion' => [$revisionWithDraft ? 'required' : 'prohibited', 'integer', 'min:1'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if ($validator->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128) {
            return $this->error('VALIDATION_FAILED', 'The request body or Idempotency-Key is invalid.', 400);
        }

        $result = $submit->execute($user, [
            'command_id' => $commandId,
            'contract_id' => $contractId,
            ...(($linkedDraft || $revisionWithDraft) ? ['draft_id' => $input['draftId'], 'draft_business_version' => (int) $input['draftBusinessVersion']] : []),
            ...($revisionWithDraft ? [
                'revision_of_claim_id' => $input['revisesClaimId'],
                'expected_revision_business_version' => (int) $input['expectedRevisionBusinessVersion'],
            ] : []),
            'lines' => array_map(static fn (array $line): array => [
                'accepted_quantity_id' => $line['acceptedQuantityId'],
                'accepted_quantity_business_version' => (int) $line['acceptedQuantityBusinessVersion'],
                'claimed_quantity' => $line['claimedQuantity'],
            ], array_values($input['lines'])),
        ]);

        return match ($result['status']) {
            'submitted' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Contractor Site Engineer grant is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The Contract, handover, accepted Site source, or idempotency key changed.', 409),
            'draft-required' => $this->error('DRAFT_REQUIRED', 'Submit an exact active Contractor draft revision.', 400),
            'revision-unavailable' => $this->error('IPC_REVISION_UNAVAILABLE', 'This IPC can only be revised after a current Resident Engineer return, and only one correction may follow each returned version.', 409),
            'work-item-mismatch' => $this->error('IPC_LINES_MUST_SHARE_WORK_ITEM', 'Submit each IPC quantity claim against one Contract work item and unit.', 422),
            'quantity-exceeded' => $this->error('CLAIM_QUANTITY_EXCEEDED', 'The claim exceeds the remaining accepted Site quantity.', 422),
            'grade-not-claimable' => $this->error('SITE_GRADE_NOT_CLAIMABLE', 'Only Grade A and Grade B accepted Site quantities can be claimed.', 422),
            default => $this->error('NOT_FOUND', 'The requested Contract payment claim is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
