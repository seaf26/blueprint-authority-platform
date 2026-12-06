<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignApprovalLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Stitch M5/M7: read-only log of CEO decisions on drawing revisions in the caller's visible disciplines. */
final class DesignApprovalLogController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignApprovalLog $log): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED', 'message' => 'Authentication is required.', 'retryable' => false]], 401);
        }
        $result = $log->read($user, strtolower($projectId));
        if ($result['status'] !== 'available') {
            return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'The approval log is unavailable.', 'retryable' => false]], 404);
        }

        return response()->json([
            'data' => [
                'projectId' => strtolower($projectId),
                'disciplines' => $result['disciplines'],
                'truncated' => $result['truncated'],
                'items' => $result['items'],
            ],
            'meta' => ['correlationId' => (string) Str::uuid(), 'dataAsOf' => now()->toISOString(), 'sourceVersion' => 1],
        ]);
    }
}
