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
            && $provided !== ['expectedBusinessVersion', 'expectedConcurrencyVersion', 'qsQuantity', 'reductionReason']
            && $provided !== ['expectedBusinessVersion', 'expectedConcurrencyVersion', 'lineDecisions', 'qsQuantity']
            && $provided !== ['expectedBusinessVersion', 'expectedConcurrencyVersion', 'lineDecisions', 'qsQuantity', 'reductionReason']) {
            return $this->error('VALIDATION_FAILED', 'The request contains unsupported or missing fields.', 400);
        }
        if (isset($input['lineDecisions']) && is_array($input['lineDecisions'])) {
            foreach ($input['lineDecisions'] as $line) {
                if (is_array($line) && array_diff(array_keys($line), ['claimLineId', 'certifiedQuantity', 'measuredQuantity', 'reductionReason', 'evidenceFileVersionIds']) !== []) {
                    return $this->error('VALIDATION_FAILED', 'A line decision contains unsupported fields.', 400);
                }
            }
        }
        $validator = Validator::make($input, [
            'expectedBusinessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'qsQuantity' => ['required', 'string', 'regex:/^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/'],
            'reductionReason' => ['sometimes', 'string', 'min:1', 'max:4000'],
            'lineDecisions' => ['sometimes', 'array', 'min:1', 'max:100'],
            'lineDecisions.*.claimLineId' => ['required_with:lineDecisions', 'uuid'],
            'lineDecisions.*.certifiedQuantity' => ['required_with:lineDecisions', 'string', 'regex:/^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/'],
            'lineDecisions.*.measuredQuantity' => ['sometimes', 'nullable', 'string', 'regex:/^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/'],
            'lineDecisions.*.reductionReason' => ['nullable', 'string', 'min:1', 'max:4000'],
            'lineDecisions.*.evidenceFileVersionIds' => ['sometimes', 'array', 'max:20'],
            'lineDecisions.*.evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct'],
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
            'line_decisions' => isset($input['lineDecisions']) ? array_map(static fn (array $line): array => [
                'claim_line_id' => $line['claimLineId'],
                'certified_quantity' => $line['certifiedQuantity'],
                'measured_quantity' => $line['measuredQuantity'] ?? null,
                'reduction_reason' => $line['reductionReason'] ?? null,
                'evidence_file_version_ids' => $line['evidenceFileVersionIds'] ?? [],
            ], $input['lineDecisions']) : null,
        ]);

        return match ($result['status']) {
            'certified' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied', 'duty-separation' => $this->error('FORBIDDEN', 'A current appointed contract-scoped Quantity Surveyor distinct from the Contractor submitter is required.', 403),
            'quantity-exceeded' => $this->error('QS_QUANTITY_EXCEEDED', 'The certified quantity cannot exceed the submitted IPC quantity.', 422),
            'unsupported-excess' => $this->error('QS_UNSUPPORTED_EXCESS', 'The certified quantity exceeds the accepted Site quantity remaining after other submitted claims.', 422),
            'reduction-reason-required' => $this->error('QS_REDUCTION_REASON_REQUIRED', 'A reduction from the submitted IPC quantity requires a written reason.', 422),
            'line-allocation-required' => $this->error('QS_LINE_ALLOCATION_REQUIRED', 'A multi-line reduction requires an exact quantity and reason for each affected line.', 422),
            'line-allocation-invalid', 'line-allocation-total-mismatch' => $this->error('QS_LINE_ALLOCATION_INVALID', 'QS line quantities must identify every claim line once and sum exactly to the certified total.', 422),
            'source-changed', 'retry-conflict', 'already-certified' => $this->error('VERSION_CONFLICT', 'The submitted IPC target, version, decision, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Contract IPC claim is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
