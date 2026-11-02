<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ListScopedDailyProgressReports;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListScopedDailyProgressReportsController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListScopedDailyProgressReports $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'DAILY_REPORTS_NOT_FOUND', 'message' => 'Daily reports not found.', 'retryable' => false]], 404);
        }

        $result = $list->list($user, $contractId);
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'DAILY_REPORTS_NOT_FOUND', 'message' => 'Daily reports not found.', 'retryable' => false]], 404);
        }

        return response()->json(['data' => ['items' => $result['items']], 'meta' => ['projection_version' => 1, 'data_as_of' => now()->toISOString()]]);
    }
}
