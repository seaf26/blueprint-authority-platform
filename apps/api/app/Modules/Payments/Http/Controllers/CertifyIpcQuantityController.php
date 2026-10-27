<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\CertifyIpcQuantity;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class CertifyIpcQuantityController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $claimId, CertifyIpcQuantity $certify): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current QS payment authority is required.', 403);
        }

        $input = $request->all();
        $provided = array_keys($input);
        sort($provided);
        if ($provided !== ['expectedBusinessVersion', 'expectedConcurrencyVersion', 'qsQuantity']
            && $provided !== ['expectedBusinessVersion', 'expectedConcurrencyVersion', 'qsQuantity', 'reductionReason']) {
            return $this->error('VALIDATION_FAILED', 'The request contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($input, [
            'expectedBusinessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'qsQuantity' => ['required', 'string', 'regex:/^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/'],
            'reductionReason' => ['sometimes', 'string', 'min:1', 'max:4000'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if ($validator->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128) {
            return $this->error('VALIDATION_FAILED', 'The request body or Idempotency-Key is invalid.', 400);
        }

        $result = $certify->execute($user, [
            'command_id' => $commandId,
            'contract_id' => $contractId,
            'claim_id' => $claimId,
            'expected_business_version' => (int) $input['expectedBusinessVersion'],
            'expected_concurrency_version' => (int) $input['expectedConcurrencyVersion'],
            'qs_quantity' => $input['qsQuantity'],
            'reduction_reason' => $input['reductionReason'] ?? null,
        ]);

        return match ($result['status']) {
            'certified' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied', 'duty-separation' => $this->error('FORBIDDEN', 'A current appointed contract-scoped Quantity Surveyor distinct from the Contractor submitter is required.', 403),
            'quantity-exceeded' => $this->error('QS_QUANTITY_EXCEEDED', 'The certified quantity cannot exceed the submitted IPC quantity.', 422),
            'reduction-reason-required' => $this->error('QS_REDUCTION_REASON_REQUIRED', 'A reduction from the submitted IPC quantity requires a written reason.', 422),
            'source-changed', 'retry-conflict', 'already-certified' => $this->error('VERSION_CONFLICT', 'The submitted IPC target, version, decision, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Contract IPC claim is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
