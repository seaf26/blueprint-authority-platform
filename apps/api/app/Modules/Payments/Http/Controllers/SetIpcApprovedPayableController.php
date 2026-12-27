<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\SetIpcApprovedPayable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SetIpcApprovedPayableController extends Controller
{
    private const KEYS = ['approvedPayableCurrency', 'approvedPayableEvidenceFileVersionId', 'approvedPayableMinor', 'businessVersion', 'commandId', 'commandType', 'expectedConcurrencyVersion', 'retryKey', 'target'];

    public function __invoke(Request $request, string $contractId, string $ipcVersionId, SetIpcApprovedPayable $set): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Owner payment-instruction authority is required.', 403);
        }
        $body = $request->all();
        if (array_keys($body) !== ['command'] || ! is_array($body['command'] ?? null)) {
            return $this->error('VALIDATION_FAILED', 'The request must contain one command.', 400);
        }
        $command = $body['command'];
        $keys = array_keys($command);
        sort($keys);
        if ($keys !== self::KEYS) {
            return $this->error('VALIDATION_FAILED', 'The command contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($command, [
            'commandId' => ['required', 'uuid'],
            'commandType' => ['required', 'in:ipc.approved-payable-set'],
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
            'approvedPayableMinor' => ['required', 'integer', 'min:1', 'max:99999999999999'],
            'approvedPayableCurrency' => ['required', 'string', 'regex:/^[A-Z]{3}$/'],
            'approvedPayableEvidenceFileVersionId' => ['required', 'uuid'],
        ]);
        if ($validator->fails() || $command['target']['recordId'] !== $ipcVersionId || $command['businessVersion'] !== $command['target']) {
            return $this->error('VALIDATION_FAILED', 'The command target or business version is invalid.', 400);
        }

        $result = $set->execute($user, [
            'command_id' => $command['commandId'],
            'claim_id' => $ipcVersionId,
            'contract_id' => $contractId,
            'expected_business_version' => (int) $command['target']['businessVersion'],
            'expected_concurrency_version' => (int) $command['expectedConcurrencyVersion'],
            'retry_key' => $command['retryKey'],
            'approved_payable_minor' => (int) $command['approvedPayableMinor'],
            'approved_payable_currency' => $command['approvedPayableCurrency'],
            'approved_payable_evidence_file_version_id' => $command['approvedPayableEvidenceFileVersionId'],
        ]);

        return match ($result['status']) {
            'payable-set' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied', 'duty-separation' => $this->error('FORBIDDEN', 'A current contract-scoped Owner CEO or Owner Finance actor distinct from the Contractor, QS, and Resident Engineer is required.', 403),
            'payable-source-invalid' => $this->error('PAYABLE_SOURCE_UNAVAILABLE', 'The payable amount requires one immutable approved-payable evidence file for this exact IPC version.', 422),
            'certificate-required' => $this->error('PAYMENT_CERTIFICATE_REQUIRED', 'This contract has payment rules, so the amount comes from its payment certificate.', 409),
            'not-approved' => $this->error('OWNER_APPROVAL_REQUIRED', 'This IPC version has no current Owner approval to add a payable amount to.', 409),
            'already-set' => $this->error('PAYABLE_ALREADY_SET', 'This IPC version already has an approved payable amount.', 409),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The submitted IPC target, version, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Contract IPC claim is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
