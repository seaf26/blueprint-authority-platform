<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteInspectionQueue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListSiteInspectionQueueController extends Controller
{
    public function __invoke(Request $request, string $contractId, SiteInspectionQueue $queue): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'CONTRACT_NOT_FOUND', 'message' => 'Contract not found.', 'retryable' => false]], 404);
        }

        $result = $queue->list($user, $contractId);
        if ($result['status'] === 'inaccessible') {
            return response()->json(['error' => ['code' => 'CONTRACT_NOT_FOUND', 'message' => 'Contract not found.', 'retryable' => false]], 404);
        }

        return response()->json([
            'data' => ['items' => $result['items']],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toISOString()],
        ]);
    }
}
