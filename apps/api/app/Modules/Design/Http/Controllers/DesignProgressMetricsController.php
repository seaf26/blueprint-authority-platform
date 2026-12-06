<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignProgressMetrics;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Stitch diagram M6/M7: read-only design progress numbers for the project and each visible discipline. */
final class DesignProgressMetricsController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignProgressMetrics $metrics): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED', 'message' => 'Authentication is required.', 'retryable' => false]], 401);
        }
        $result = $metrics->read($user, strtolower($projectId));
        if ($result['status'] !== 'available') {
            return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'The design progress numbers are unavailable.', 'retryable' => false]], 404);
        }

        return response()->json([
            'data' => ['projectId' => strtolower($projectId), 'totals' => $result['totals'], 'disciplines' => $result['disciplines']],
            'meta' => ['correlationId' => (string) Str::uuid(), 'dataAsOf' => now()->toISOString(), 'sourceVersion' => 1],
        ]);
    }
}
