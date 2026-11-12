<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\RecordOwnerIpcDisputeReReview;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class RecordOwnerIpcDisputeReReviewController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $disputeId, RecordOwnerIpcDisputeReReview $record): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current appointed Resident Engineer authority is required.', 403);
        }
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        if ($keys !== ['expectedBusinessVersion', 'expectedConcurrencyVersion', 'responseReason']) {
            return $this->error('VALIDATION_FAILED', 'Unsupported or missing fields.', 400);
        }
        if (is_string($input['responseReason'] ?? null)) {
            $input['responseReason'] = trim($input['responseReason']);
        }
        $validator = Validator::make($input, [
            'expectedBusinessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'responseReason' => ['required', 'string', 'min:5', 'max:4000'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if ($validator->fails() || ! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('VALIDATION_FAILED', 'Invalid response or Idempotency-Key.', 400);
        }
        $result = $record->execute($user, [
            'command_id' => $commandId, 'contract_id' => $contractId, 'dispute_id' => $disputeId,
            'expected_business_version' => (int) $input['expectedBusinessVersion'],
            'expected_concurrency_version' => (int) $input['expectedConcurrencyVersion'], 'response_reason' => trim($input['responseReason']),
        ]);

        return match ($result['status']) {
            'reviewed' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied', 'duty-separation' => $this->error('FORBIDDEN', 'The appointed Resident Engineer who issued this certification must respond, distinct from the Contractor, QS, and Owner.', 403),
            'already-reviewed' => $this->error('ALREADY_REVIEWED', 'This Owner dispute has already received an RE response.', 409),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The IPC source, version, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Owner IPC dispute is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
