<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\RecordOwnerIpcDispute;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class RecordOwnerIpcDisputeController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $claimId, RecordOwnerIpcDispute $record): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Owner payment authority is required.', 403);
        }
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        if ($keys !== ['expectedBusinessVersion', 'expectedConcurrencyVersion', 'reason']) {
            return $this->error('VALIDATION_FAILED', 'Unsupported or missing fields.', 400);
        }
        if (is_string($input['reason'] ?? null)) {
            $input['reason'] = trim($input['reason']);
        }
        $validator = Validator::make($input, [
            'expectedBusinessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'reason' => ['required', 'string', 'min:5', 'max:4000'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if ($validator->fails() || ! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('VALIDATION_FAILED', 'Invalid dispute reason or Idempotency-Key.', 400);
        }
        $result = $record->execute($user, [
            'command_id' => $commandId, 'contract_id' => $contractId, 'claim_id' => $claimId,
            'expected_business_version' => (int) $input['expectedBusinessVersion'],
            'expected_concurrency_version' => (int) $input['expectedConcurrencyVersion'], 'reason' => trim($input['reason']),
        ]);

        return match ($result['status']) {
            'disputed' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied', 'duty-separation' => $this->error('FORBIDDEN', 'A current Owner distinct from the Contractor, QS, and Resident Engineer is required.', 403),
            'dispute-already-open' => $this->error('DISPUTE_ALREADY_OPEN', 'This IPC already has an unresolved Owner dispute.', 409),
            'already-instructed' => $this->error('OWNER_INSTRUCTION_EXISTS', 'An Owner dispute cannot be opened after an Owner instruction is recorded.', 409),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The IPC source, version, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Contract IPC claim is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
