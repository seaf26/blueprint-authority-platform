<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ContractProgrammeWorkflow;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class SubmitContractProgrammeController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $programmeId, ContractProgrammeWorkflow $workflow): JsonResponse
    {
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        if ($keys !== ['expected_contract_business_version', 'expected_contract_record_version', 'expected_programme_business_version'] || ! is_string($request->header('Idempotency-Key'))) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        foreach ($input as $value) {
            if (! is_int($value) || $value < 1) {
                return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
            }
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        $result = $workflow->submit($user, $contractId, $programmeId, $input['expected_contract_business_version'], $input['expected_contract_record_version'], $input['expected_programme_business_version'], $request->header('Idempotency-Key'));

        return $this->respond($result);
    }

    /** @param array<string,mixed> $result */
    private function respond(array $result): JsonResponse
    {
        $code = $result['status'];
        $http = match ($code) {
            'created' => 201, 'replayed' => 200, 'inaccessible' => 404, 'denied' => 403, 'version-conflict', 'revision-conflict', 'retry-conflict' => 409, default => 422
        };

        return response()->json(isset($result['data']) ? ['data' => $result['data']] : ['error' => ['code' => strtoupper(str_replace('-', '_', $code))]], $http);
    }
}
