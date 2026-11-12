<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ContractProgrammeWorkflow;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SubmitContractWeeklyProgressController extends Controller
{
    public function __invoke(Request $request, string $contractId, ContractProgrammeWorkflow $workflow): JsonResponse
    {
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        $expected = ['actuals', 'correction_of_report_id', 'correction_reason', 'expected_contract_business_version', 'week_ending'];
        sort($expected);
        if ($keys !== $expected || ! is_string($request->header('Idempotency-Key'))) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $validator = Validator::make($input, ['expected_contract_business_version' => ['required', 'integer', 'min:1'], 'week_ending' => ['required', 'date_format:Y-m-d'], 'actuals' => ['required', 'array', 'min:1', 'max:5000'], 'actuals.*.activity_id' => ['required', 'string', 'max:120', 'distinct'], 'actuals.*.actual_start' => ['nullable', 'date_format:Y-m-d'], 'actuals.*.actual_end' => ['nullable', 'date_format:Y-m-d'], 'actuals.*.percent_complete' => ['required', 'numeric', 'min:0', 'max:100'], 'correction_of_report_id' => ['nullable', 'uuid'], 'correction_reason' => ['nullable', 'string', 'max:4000']]);
        if ($validator->fails()) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $data = $validator->validated();
        if (($data['correction_of_report_id'] ?? null) !== null && trim((string) ($data['correction_reason'] ?? '')) === '') {
            return response()->json(['error' => ['code' => 'CORRECTION_REASON_REQUIRED']], 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        $result = $workflow->weekly($user, $contractId, $request->header('Idempotency-Key'), $data);
        $code = $result['status'];
        $http = match ($code) {
            'created' => 201, 'replayed' => 200, 'inaccessible' => 404, 'denied' => 403, 'version-conflict', 'retry-conflict' => 409, default => 422
        };

        return response()->json(isset($result['data']) ? ['data' => $result['data']] : ['error' => ['code' => strtoupper(str_replace('-', '_', $code))]], $http);
    }
}
