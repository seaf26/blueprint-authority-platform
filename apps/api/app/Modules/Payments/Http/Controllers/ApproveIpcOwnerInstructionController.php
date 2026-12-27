<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ApproveIpcOwnerInstruction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ApproveIpcOwnerInstructionController extends Controller
{
    public function __invoke(Request $request, string $ipcVersionId, ApproveIpcOwnerInstruction $approve): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Owner payment-instruction authority is required.', 403);
        }

        $body = $request->all();
        $provided = array_keys($body);
        sort($provided);
        if ($provided !== ['command'] || ! is_array($body['command'])) {
            return $this->error('VALIDATION_FAILED', 'The request contains unsupported or missing fields.', 400);
        }
        $command = $body['command'];
        $commandKeys = array_keys($command);
        sort($commandKeys);
        $baseKeys = ['businessVersion', 'commandId', 'commandType', 'evidenceFileVersionIds', 'expectedConcurrencyVersion', 'retryKey', 'target'];
        $payableKeys = [...$baseKeys, 'approvedPayableMinor', 'approvedPayableCurrency', 'approvedPayableEvidenceFileVersionId'];
        sort($payableKeys);
        if (! in_array($commandKeys, [$baseKeys, $payableKeys], true)) {
            return $this->error('VALIDATION_FAILED', 'The command contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($command, [
            'commandId' => ['required', 'uuid'],
            'commandType' => ['required', 'in:ipc.owner-approve'],
            'target' => ['required', 'array:recordType,recordId,businessVersion'],
            'target.recordType' => ['required', 'in:ipc-version'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'businessVersion' => ['required', 'array:recordType,recordId,businessVersion'],
            'businessVersion.recordType' => ['required', 'in:ipc-version'],
            'businessVersion.recordId' => ['required', 'uuid'],
            'businessVersion.businessVersion' => ['required', 'integer', 'min:1'],
            'evidenceFileVersionIds' => ['present', 'array', 'size:0'],
            'retryKey' => ['required', 'string', 'regex:/^[A-Za-z][A-Za-z0-9._:-]{2,127}$/'],
            'approvedPayableMinor' => ['sometimes', 'integer', 'min:1', 'max:99999999999999'],
            'approvedPayableCurrency' => ['sometimes', 'string', 'regex:/^[A-Z]{3}$/'],
            'approvedPayableEvidenceFileVersionId' => ['sometimes', 'uuid'],
        ]);
        if ($validator->fails()
            || $command['target']['recordId'] !== $ipcVersionId
            || $command['businessVersion'] !== $command['target']
            || array_key_exists('approvedPayableMinor', $command) !== array_key_exists('approvedPayableEvidenceFileVersionId', $command)
            || array_key_exists('approvedPayableMinor', $command) !== array_key_exists('approvedPayableCurrency', $command)) {
            return $this->error('VALIDATION_FAILED', 'The command target or business version is invalid.', 400);
        }

        $result = $approve->execute($user, [
            'command_id' => $command['commandId'],
            'claim_id' => $ipcVersionId,
            'expected_business_version' => (int) $command['target']['businessVersion'],
            'expected_concurrency_version' => (int) $command['expectedConcurrencyVersion'],
            'retry_key' => $command['retryKey'],
            'approved_payable_minor' => isset($command['approvedPayableMinor']) ? (int) $command['approvedPayableMinor'] : null,
            'approved_payable_currency' => $command['approvedPayableCurrency'] ?? null,
            'approved_payable_evidence_file_version_id' => $command['approvedPayableEvidenceFileVersionId'] ?? null,
        ]);

        return match ($result['status']) {
            'instruction-issued', 'replayed' => response()->json(['data' => $result['result']], 202),
            'denied', 'duty-separation' => $this->error('FORBIDDEN', 'A current contract-scoped Owner CEO or separately authorised Owner Finance actor distinct from the Contractor, QS, and Resident Engineer is required.', 403),
            'payable-source-invalid' => $this->error('PAYABLE_SOURCE_UNAVAILABLE', 'The payable amount requires one immutable evidence pin for this exact IPC version.', 422),
            'certificate-required' => $this->error('PAYMENT_CERTIFICATE_REQUIRED', 'This contract has payment rules. Approve the amount on its payment certificate.', 409),
            'qs-decision-required' => $this->error('QS_DECISION_REQUIRED', 'A current QS decision is required before Owner instruction.', 409),
            're-certification-required' => $this->error('RE_CERTIFICATION_REQUIRED', 'A current Resident Engineer certification is required before Owner instruction.', 409),
            'owner-dispute-open' => $this->error('OWNER_DISPUTE_OPEN', 'Owner instruction is unavailable until the Resident Engineer records a response to the current Owner dispute.', 409),
            'source-changed', 'retry-conflict', 'already-instructed' => $this->error('VERSION_CONFLICT', 'The submitted IPC target, version, certification source, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Contract IPC claim is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
