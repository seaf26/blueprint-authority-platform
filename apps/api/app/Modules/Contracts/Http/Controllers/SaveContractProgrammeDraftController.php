<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ContractProgrammeWorkflow;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SaveContractProgrammeDraftController extends Controller
{
    public function __invoke(Request $request, string $contractId, ContractProgrammeWorkflow $workflow): JsonResponse
    {
        $commandId = $request->header('Idempotency-Key');
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        $allowed = ['activities', 'expected_contract_business_version', 'expected_contract_record_version', 'planned_completion_date', 'programme_id', 'source_file_version_id'];
        sort($allowed);
        $required = ['activities', 'expected_contract_business_version', 'expected_contract_record_version', 'planned_completion_date', 'source_file_version_id'];
        sort($required);
        if (! is_string($commandId) || strlen($commandId) < 3 || strlen($commandId) > 128 || array_diff($keys, $allowed) !== [] || array_diff($required, $keys) !== []) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $validator = Validator::make($input, [
            'expected_contract_business_version' => ['required', 'integer', 'min:1'], 'expected_contract_record_version' => ['required', 'integer', 'min:1'],
            'planned_completion_date' => ['required', 'date_format:Y-m-d'], 'source_file_version_id' => ['nullable', 'uuid'], 'programme_id' => ['sometimes', 'uuid'],
            'activities' => ['required', 'array', 'min:1', 'max:5000'], 'activities.*.activity_id' => ['required', 'string', 'max:120', 'distinct'],
            'activities.*.discipline' => ['required', 'string', 'max:120'], 'activities.*.planned_start' => ['required', 'date_format:Y-m-d'],
            'activities.*.planned_end' => ['required', 'date_format:Y-m-d'], 'activities.*.duration_days' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:36500'],
            'activities.*.calendar_ref' => ['sometimes', 'nullable', 'string', 'max:120'],
            'activities.*.predecessors' => ['sometimes', 'array', 'max:5000'], 'activities.*.predecessors.*' => ['string', 'max:200'],
            'activities.*.resources' => ['sometimes', 'array', 'max:100'], 'activities.*.resources.*' => ['string', 'max:200'],
            'activities.*.milestone_ref' => ['nullable', 'string', 'max:200'], 'activities.*.critical_path' => ['sometimes', 'boolean'],
            'activities.*.cash_flow' => ['sometimes', 'array', 'max:1200'], 'activities.*.cash_flow.*.period' => ['required_with:activities.*.cash_flow', 'date_format:Y-m-d'],
            'activities.*.cash_flow.*.amount_minor' => ['required_with:activities.*.cash_flow', 'integer', 'min:0'], 'activities.*.cash_flow.*.currency' => ['required_with:activities.*.cash_flow', 'regex:/^[A-Z]{3}$/'],
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST', 'details' => $validator->errors()]], 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        $result = $workflow->saveDraft($user, $contractId, $commandId, $validator->validated());

        return $this->respond($result);
    }

    /** @param array<string,mixed> $result */
    private function respond(array $result): JsonResponse
    {
        $status = match ($result['status']) {
            'created' => 201, 'updated', 'replayed' => 200, 'inaccessible' => 404, 'denied' => 403, 'version-conflict', 'retry-conflict', 'revision-locked', 'programme-identity-conflict' => 409, default => 422
        };

        return response()->json(isset($result['data']) ? ['data' => $result['data']] : ['error' => ['code' => strtoupper(str_replace('-', '_', $result['status']))]], $status);
    }
}
