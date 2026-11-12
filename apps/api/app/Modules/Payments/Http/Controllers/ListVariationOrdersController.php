<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\VariationOrderLifecycle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListVariationOrdersController extends Controller
{
    public function __invoke(Request $request, string $contractId, VariationOrderLifecycle $lifecycle): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'FORBIDDEN', 'message' => 'Current Contract authority is required.', 'retryable' => false]], 403);
        }
        $result = $lifecycle->list($user, $contractId);

        return $result['status'] === 'ready'
            ? response()->json(['data' => $result['data']])
            : response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'The requested Contract variation-order history is unavailable.', 'retryable' => false]], 404);
    }
}
