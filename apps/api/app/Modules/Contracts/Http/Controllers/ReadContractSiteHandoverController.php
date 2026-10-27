<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Contracts\Services\ReadContractSiteHandover;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadContractSiteHandoverController extends Controller
{
    public function __invoke(Request $request, string $contractId, ReadContractSiteHandover $handover): JsonResponse
    {
        $result = $handover->execute($request->user(), $contractId);
        if ($result === null) {
            return response()->json(['error' => ['code' => 'CONTRACT_NOT_FOUND', 'message' => 'The contract was not found.', 'retryable' => false]], 404);
        }

        return response()->json(['data' => $result, 'meta' => ['data_as_of' => now()->toISOString()]]);
    }
}
