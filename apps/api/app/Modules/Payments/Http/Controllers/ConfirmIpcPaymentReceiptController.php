<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ConfirmIpcPaymentReceipt;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ConfirmIpcPaymentReceiptController extends Controller
{
    public function __invoke(Request $request, string $ipcVersionId, ConfirmIpcPaymentReceipt $confirm): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'A current Contractor receipt authority is required.', 403);
        }
        $body = $request->all();
        if (array_keys($body) !== ['command'] || ! is_array($body['command'] ?? null)) {
            return $this->error('VALIDATION_FAILED', 'The request must contain one command.', 400);
        }
        $command = $body['command'];
        $keys = array_keys($command);
        sort($keys);
        $expected = ['businessVersion', 'commandId', 'commandType', 'evidenceFileVersionIds', 'expectedConcurrencyVersion', 'retryKey', 'target', 'verifiedPaymentEventId'];
        if ($keys !== $expected) {
            return $this->error('VALIDATION_FAILED', 'The command contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($command, [
            'commandId' => ['required', 'uuid'], 'commandType' => ['required', 'in:ipc.receipt-confirm'],
            'target' => ['required', 'array:recordType,recordId,businessVersion'], 'target.recordType' => ['required', 'in:ipc-version'],
            'target.recordId' => ['required', 'uuid'], 'target.businessVersion' => ['required', 'integer', 'min:1'],
            'businessVersion' => ['required', 'array:recordType,recordId,businessVersion'],
            'businessVersion.recordType' => ['required', 'in:ipc-version'], 'businessVersion.recordId' => ['required', 'uuid'],
            'businessVersion.businessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'verifiedPaymentEventId' => ['required', 'uuid'],
            'retryKey' => ['required', 'string', 'regex:/^[A-Za-z][A-Za-z0-9._:-]{2,127}$/'],
            'evidenceFileVersionIds' => ['required', 'array', 'size:0'],
        ]);
        if ($validator->fails()
            || $command['target']['recordType'] !== $command['businessVersion']['recordType']
            || $command['target']['recordId'] !== $command['businessVersion']['recordId']
            || (int) $command['target']['businessVersion'] !== (int) $command['businessVersion']['businessVersion']
            || $command['target']['recordId'] !== $ipcVersionId) {
            return $this->error('VALIDATION_FAILED', 'The exact IPC selector or receipt facts are invalid.', 400);
        }
        $result = $confirm->execute($user, [
            'command_id' => $command['commandId'], 'claim_id' => $ipcVersionId,
            'expected_business_version' => (int) $command['target']['businessVersion'],
            'expected_concurrency_version' => (int) $command['expectedConcurrencyVersion'],
            'installment_event_id' => $command['verifiedPaymentEventId'],
        ]);

        return match ($result['status']) {
            'confirmed', 'replayed' => response()->json(['data' => $result['result']], 202),
            'denied', 'duty-separation' => $this->error('FORBIDDEN', 'A distinct Contractor Director with current payment.receipt.confirm authority is required.', 403),
            'already-received', 'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The exact payment event or receipt command changed.', 409),
            default => $this->error('NOT_FOUND', 'The verified IPC payment event is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
