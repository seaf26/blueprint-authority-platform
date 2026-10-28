<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Contracts\Services\ListEligibleContractSiteHandoverSigners;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListEligibleContractSiteHandoverSignersController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListEligibleContractSiteHandoverSigners $signers): JsonResponse
    {
        $result = $signers->execute($request->user(), $contractId);

        return match ($result['status']) {
            'ready' => response()->json(['data' => $result['signers'], 'meta' => ['data_as_of' => now()->toISOString()]]),
            'denied' => response()->json(['error' => ['code' => 'FORBIDDEN', 'message' => 'The current account cannot create this handover.', 'retryable' => false]], 403),
            default => response()->json(['error' => ['code' => 'CONTRACT_NOT_FOUND', 'message' => 'The contract was not found.', 'retryable' => false]], 404),
        };
    }
}
