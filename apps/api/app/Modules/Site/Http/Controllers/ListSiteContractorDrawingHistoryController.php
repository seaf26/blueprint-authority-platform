<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteContractorDrawingHistory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListSiteContractorDrawingHistoryController extends Controller
{
    public function __invoke(Request $request, string $contractId, SiteContractorDrawingHistory $history): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }
        $result = $history->list($user, $contractId);

        return $result['status'] === 'ready'
            ? response()->json(['data' => ['items' => $result['items']]])
            : $this->notFound();
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'DRAWING_HISTORY_NOT_FOUND', 'message' => 'Drawing history is unavailable for the current account.', 'retryable' => false]], 404);
    }
}
