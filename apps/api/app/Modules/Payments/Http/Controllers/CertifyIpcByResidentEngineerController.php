<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\CertifyIpcByResidentEngineer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class CertifyIpcByResidentEngineerController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $claimId, CertifyIpcByResidentEngineer $certify): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current RE payment authority is required.', 403);
        }

        $input = $request->all();
        $provided = array_keys($input);
        sort($provided);
        if ($provided !== ['expectedBusinessVersion', 'expectedConcurrencyVersion']) {
            return $this->error('VALIDATION_FAILED', 'The request contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($input, [
            'expectedBusinessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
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
        ]);

        return match ($result['status']) {
            'certified' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied', 'duty-separation' => $this->error('FORBIDDEN', 'A current appointed contract-scoped Resident Engineer distinct from the Contractor submitter and QS is required.', 403),
            'qs-decision-required' => $this->error('QS_DECISION_REQUIRED', 'A current QS decision is required before RE certification.', 409),
            'source-changed', 'retry-conflict', 'already-certified' => $this->error('VERSION_CONFLICT', 'The submitted IPC target, version, decision, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Contract IPC claim is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
