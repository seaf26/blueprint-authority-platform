<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ContractProgrammeWorkflow;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadContractProgrammeController extends Controller
{
    public function __invoke(Request $request, string $contractId, ContractProgrammeWorkflow $workflow): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        $result = $workflow->read($user, $contractId);

        return match ($result['status']) {
            'ready' => response()->json(['data' => $result['data'], 'meta' => ['data_as_of' => now()->toISOString()]]),
            'inaccessible' => response()->json(['error' => ['code' => 'CONTRACT_NOT_FOUND']], 404),
            default => response()->json(['error' => ['code' => 'FORBIDDEN']], 403),
        };
    }
}
