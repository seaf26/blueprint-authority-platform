<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\RecordIpcPaymentInstallment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class RecordIpcPaymentInstallmentController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $ipcVersionId, RecordIpcPaymentInstallment $record): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'A separately authorized Finance verifier is required.', 403);
        }

        $body = $request->all();
        if (array_keys($body) !== ['command'] || ! is_array($body['command'] ?? null)) {
            return $this->error('VALIDATION_FAILED', 'The request must contain one command.', 400);
        }
        $command = $body['command'];
        $keys = array_keys($command);
        sort($keys);
        $expected = ['amountMinor', 'businessVersion', 'commandId', 'commandType', 'currency', 'evidenceFileVersionIds', 'expectedConcurrencyVersion', 'retryKey', 'target', 'transferReference', 'transferredAt', 'verifiedTransferId'];
        if ($keys !== $expected) {
            return $this->error('VALIDATION_FAILED', 'The command contains unsupported or missing fields.', 400);
        }

        $validator = Validator::make($command, [
            'commandId' => ['required', 'uuid'],
            'commandType' => ['required', 'in:ipc.payment-record'],
            'target' => ['required', 'array:recordType,recordId,businessVersion'],
            'target.recordType' => ['required', 'in:ipc-version'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'businessVersion' => ['required', 'array:recordType,recordId,businessVersion'],
            'businessVersion.recordType' => ['required', 'in:ipc-version'],
            'businessVersion.recordId' => ['required', 'uuid'],
            'businessVersion.businessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'retryKey' => ['required', 'string', 'regex:/^[A-Za-z][A-Za-z0-9._:-]{2,127}$/'],
            'transferReference' => ['required', 'string', 'max:128', 'regex:/^[A-Za-z0-9][A-Za-z0-9._:\/-]{2,127}$/'],
            'verifiedTransferId' => ['required', 'uuid'],
            'amountMinor' => ['required', 'integer', 'min:1', 'max:99999999999999'],
            'currency' => ['required', 'string', 'regex:/^[A-Z]{3}$/'],
            'transferredAt' => ['required', 'date_format:Y-m-d\TH:i:sP'],
            'evidenceFileVersionIds' => ['required', 'array', 'min:1', 'max:10'],
            'evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        if ($validator->fails()
            || $command['target']['recordType'] !== $command['businessVersion']['recordType']
            || $command['target']['recordId'] !== $command['businessVersion']['recordId']
            || (int) $command['target']['businessVersion'] !== (int) $command['businessVersion']['businessVersion']
            || $command['target']['recordId'] !== $ipcVersionId) {
            return $this->error('VALIDATION_FAILED', 'The exact IPC selector or installment facts are invalid.', 400);
        }

        $result = $record->execute($user, [
            'command_id' => $command['commandId'],
            'claim_id' => $ipcVersionId,
            'contract_id' => $contractId,
            'expected_business_version' => (int) $command['target']['businessVersion'],
            'expected_concurrency_version' => (int) $command['expectedConcurrencyVersion'],
            'retry_key' => $command['retryKey'],
            'transfer_reference' => trim($command['transferReference']),
            'verified_transfer_id' => $command['verifiedTransferId'],
            'amount_minor' => (int) $command['amountMinor'],
            'currency' => $command['currency'],
            'transferred_at' => $command['transferredAt'],
            'evidence_file_version_ids' => $command['evidenceFileVersionIds'],
        ]);

        return match ($result['status']) {
            'verified', 'replayed' => response()->json(['data' => $result['result']], 202),
            'denied', 'duty-separation' => $this->error('FORBIDDEN', 'The current exact-contract payment.installment.verify grant and distinct Finance duty are required.', 403),
            'payment-source-unavailable' => $this->error('PAYMENT_TERMS_UNAVAILABLE', 'A current Owner-approved payable amount, QS decision, and RE certification are required.', 409),
            'evidence-unavailable' => $this->error('EVIDENCE_UNAVAILABLE', 'The evidence pin is not an immutable file version for this exact IPC.', 422),
            'duplicate-transfer', 'amount-exceeds-balance', 'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The transfer, payable balance, IPC version, or retry identity conflicts with current records.', 409),
            default => $this->error('NOT_FOUND', 'The requested IPC installment is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
