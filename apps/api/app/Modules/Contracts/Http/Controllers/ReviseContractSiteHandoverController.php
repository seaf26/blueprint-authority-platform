<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Contracts\Services\RecordContractSiteHandover;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ReviseContractSiteHandoverController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $handoverId, RecordContractSiteHandover $handover): JsonResponse
    {
        $commandId = $request->header('Idempotency-Key');
        if (! is_string($commandId) || strlen($commandId) < 3 || strlen($commandId) > 128) {
            return $this->error('INVALID_REQUEST', 'An Idempotency-Key between 3 and 128 characters is required.', 422);
        }
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        $expected = [
            'constraints', 'contract_business_version', 'effective_date', 'expected_contract_record_version',
            'expected_handover_version', 'inspection_date', 'observations', 'site_conditions',
        ];
        sort($expected);
        if ($keys !== $expected) {
            return $this->error('INVALID_REQUEST', 'The handover revision fields are invalid.', 422);
        }
        $validator = Validator::make($input, [
            'expected_contract_record_version' => ['required', 'integer', 'min:1'],
            'contract_business_version' => ['required', 'integer', 'min:1'],
            'expected_handover_version' => ['required', 'integer', 'min:1'],
            'effective_date' => ['required', 'date_format:Y-m-d'],
            'inspection_date' => ['required', 'date_format:Y-m-d', 'before_or_equal:effective_date'],
            'site_conditions' => ['required', 'string', 'min:1', 'max:10000'],
            'constraints' => ['required', 'string', 'min:1', 'max:10000'],
            'observations' => ['required', 'string', 'min:1', 'max:10000'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The handover revision fields are invalid.', 422, $validator->errors()->toArray());
        }

        $result = $handover->revise($request->user(), $contractId, $handoverId, $commandId, $validator->validated());

        return match ($result['status']) {
            'committed' => $this->success($this->publicResult($result['result']), 201),
            'replayed' => $this->success($this->publicResult($result['result']), 200),
            'denied' => $this->error('FORBIDDEN', 'Current Resident Engineer handover authority is required.', 403),
            'inaccessible' => $this->error('HANDOVER_NOT_FOUND', 'The active handover was not found.', 404),
            'contract-inactive' => $this->error('HANDOVER_PRECONDITION_FAILED', 'An active contract is required.', 422),
            'accepted-loa-unavailable' => $this->error('ACCEPTED_LOA_UNAVAILABLE', 'The exact accepted LOA reference is unavailable.', 422),
            'stale-contract' => $this->error('CONTRACT_VERSION_CONFLICT', 'The contract has changed. Refresh it and retry.', 409),
            'stale-handover' => $this->error('HANDOVER_VERSION_CONFLICT', 'The handover has changed. Refresh it and retry.', 409),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was already used for different input.', 409),
            default => $this->error('HANDOVER_UNAVAILABLE', 'The handover revision could not be completed.', 503),
        };
    }

    /** @param array<string,mixed> $result
     * @return array<string,mixed>
     */
    private function publicResult(array $result): array
    {
        return [
            'result_id' => $result['result_id'],
            'event_id' => $result['event_id'],
            'ref' => $result['record_ref'],
            'state' => $result['state'],
            'missing_roles' => $result['missing_roles'],
            'site_activation' => $result['site_activation'],
            'programme_status' => $result['programme_status'],
        ];
    }

    /** @param array<string,mixed> $errors */
    private function error(string $code, string $message, int $status, array $errors = []): JsonResponse
    {
        $body = ['error' => ['code' => $code, 'message' => $message, 'retryable' => false]];
        if ($errors !== []) {
            $body['error']['field_errors'] = $errors;
        }

        return response()->json($body, $status);
    }

    /** @param array<string,mixed> $data */
    private function success(array $data, int $status): JsonResponse
    {
        return response()->json(['data' => $data, 'meta' => ['data_as_of' => now()->toISOString()]], $status);
    }
}
