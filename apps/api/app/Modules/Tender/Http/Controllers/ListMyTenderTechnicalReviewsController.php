<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ListMyTenderTechnicalReviews;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListMyTenderTechnicalReviewsController extends Controller
{
    public function __invoke(Request $request, ListMyTenderTechnicalReviews $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json([
                'error' => ['code' => 'UNAUTHENTICATED', 'message' => 'Authentication is required.', 'retryable' => false],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
            ], 401);
        }

        $outcome = $list->execute($user);
        if ($outcome['status'] !== 'ready') {
            return response()->json([
                'error' => ['code' => 'FORBIDDEN', 'message' => 'A current Owner or Consultant technical evaluator account is required.', 'retryable' => false],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
            ], 403);
        }

        return response()->json([
            'data' => $outcome['data'],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ]);
    }
}
