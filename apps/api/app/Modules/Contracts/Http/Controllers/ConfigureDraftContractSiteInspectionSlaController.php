<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ConfigureDraftContractSiteInspectionSla;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ConfigureDraftContractSiteInspectionSlaController extends Controller
{
    public function __invoke(Request $request, string $contractId, ConfigureDraftContractSiteInspectionSla $service): JsonResponse
    {
        $commandId = $request->header('Idempotency-Key');
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        $expected = ['complex_hours', 'expected_contract_business_version', 'expected_contract_record_version', 'standard_hours', 'work_items'];
        sort($expected);
        if (! is_string($commandId) || strlen($commandId) < 3 || strlen($commandId) > 128 || $keys !== $expected) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $validator = Validator::make($input, [
            'expected_contract_business_version' => ['required', 'integer', 'min:1'], 'expected_contract_record_version' => ['required', 'integer', 'min:1'],
            'standard_hours' => ['required', 'numeric', 'decimal:0,3', 'gt:0', 'lte:99999.999'],
            'complex_hours' => ['required', 'numeric', 'decimal:0,3', 'gt:0', 'lte:99999.999'],
            'work_items' => ['required', 'array', 'min:1'], 'work_items.*.work_item_id' => ['required', 'uuid', 'distinct'], 'work_items.*.inspection_class' => ['required', 'in:standard,complex'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $data = $validator->validated();
        $data['standard_hours'] = number_format((float) $data['standard_hours'], 3, '.', '');
        $data['complex_hours'] = number_format((float) $data['complex_hours'], 3, '.', '');
        $result = $service->execute($user, $contractId, $commandId, $data);

        return match ($result['status']) {
            'created' => $this->success($result['data'], 201), 'replayed' => $this->success($result['data']),
            'invalid-items' => $this->error('INVALID_REQUEST', 422), 'not-draft' => $this->error('CONTRACT_DRAFT_REQUIRED', 422),
            'version-conflict' => $this->error('CONTRACT_VERSION_CONFLICT', 409), 'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 409),
            'inaccessible' => $this->error('CONTRACT_NOT_FOUND', 404), default => $this->error('FORBIDDEN', 403),
        };
    }

    /** @param array<string,mixed> $data */
    private function success(array $data, int $status = 200): JsonResponse
    {
        return response()->json(['data' => $data, 'meta' => $this->metadata()], $status);
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => 'The contract SLA configuration request could not be completed.', 'retryable' => $status === 409],
            'meta' => $this->metadata(),
        ], $status);
    }

    /** @return array{data_as_of:string} */
    private function metadata(): array
    {
        return ['data_as_of' => now()->toISOString()];
    }
}
