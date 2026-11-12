<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ListOwnerIpcQuantityDisputes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListOwnerIpcQuantityDisputesController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListOwnerIpcQuantityDisputes $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'FORBIDDEN', 'message' => 'Current Owner Contract read authority is required.', 'retryable' => false]], 403)->header('Cache-Control', 'private, no-store');
        }
        $result = $list->execute($user, $contractId);
        if ($result['status'] !== 'ok') {
            return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'The requested Contract dispute queue is unavailable.', 'retryable' => false]], 404)->header('Cache-Control', 'private, no-store');
        }

        return response()->json(['data' => $result['items']])->header('Cache-Control', 'private, no-store');
    }
}
