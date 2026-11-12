<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ContractProgrammeWorkflow;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ReviewContractProgrammeController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $programmeId, ContractProgrammeWorkflow $workflow): JsonResponse
    {
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        $expected = ['decision', 'expected_contract_business_version', 'expected_contract_record_version', 'expected_programme_business_version', 'reason', 'resident_engineer_override'];
        sort($expected);
        if ($keys !== $expected || ! is_string($request->header('Idempotency-Key'))) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $validator = Validator::make($input, ['decision' => ['required', 'in:approve,reject'], 'expected_contract_business_version' => ['required', 'integer', 'min:1'], 'expected_contract_record_version' => ['required', 'integer', 'min:1'], 'expected_programme_business_version' => ['required', 'integer', 'min:1'], 'reason' => ['nullable', 'string', 'max:4000'], 'resident_engineer_override' => ['required', 'boolean']]);
        if ($validator->fails()) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        $result = $workflow->review($user, $contractId, $programmeId, $request->header('Idempotency-Key'), $validator->validated());
        $code = $result['status'];
        $http = match ($code) {
            'created' => 201, 'replayed' => 200, 'inaccessible' => 404, 'denied' => 403, 'version-conflict', 'revision-conflict', 'retry-conflict' => 409, default => 422
        };

        return response()->json(isset($result['data']) ? ['data' => $result['data']] : ['error' => ['code' => strtoupper(str_replace('-', '_', $code))]], $http);
    }
}
