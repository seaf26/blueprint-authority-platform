<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ReadTenderAddendumWorkspace;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadTenderAddendumWorkspaceController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ReadTenderAddendumWorkspace $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED', 'message' => 'Authentication is required.', 'retryable' => false]], 401);
        }
        $outcome = $service->execute($user, $tenderId);
        if ($outcome['status'] === 'denied') {
            return response()->json(['error' => ['code' => 'FORBIDDEN', 'message' => 'Current Owner Procurement Manager authority is required.', 'retryable' => false]], 403);
        }
        if ($outcome['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'TENDER_NOT_FOUND', 'message' => 'Tender workspace not found.', 'retryable' => false]], 404);
        }

        return response()->json(['data' => $outcome['data'], 'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()]]);
    }
}
