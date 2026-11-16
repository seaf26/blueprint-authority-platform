<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ListMyDailyProgressReportDrafts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListMyDailyProgressReportDraftsController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListMyDailyProgressReportDrafts $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }
        $result = $list->list($user, $contractId);
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        return response()->json(['data' => ['items' => $result['items']], 'meta' => ['projection_version' => 1, 'data_as_of' => now()->toISOString()]]);
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'DAILY_REPORT_DRAFTS_NOT_FOUND', 'message' => 'Daily report drafts not found.', 'retryable' => false]], 404);
    }
}
