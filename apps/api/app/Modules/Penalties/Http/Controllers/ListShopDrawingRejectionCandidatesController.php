<?php

namespace App\Modules\Penalties\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Penalties\Services\ListShopDrawingRejectionCandidates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListShopDrawingRejectionCandidatesController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListShopDrawingRejectionCandidates $read): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }

        $result = $read->execute($user, $contractId);
        if ($result['status'] === 'unavailable') {
            return response()->json(['error' => ['code' => 'SOURCE_UNAVAILABLE', 'message' => 'Shop drawing rejection sources are unavailable.', 'retryable' => true]], 503);
        }
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        return response()->json(['data' => ['items' => $result['items']]]);
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'CONTRACT_NOT_FOUND', 'message' => 'Contract not found.', 'retryable' => false]], 404);
    }
}
