<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteRfiHistory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListSiteRfiHistoryController extends Controller
{
    public function __invoke(Request $request, string $contractId, SiteRfiHistory $history): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error(401);
        }

        $result = $history->list($user, $contractId);
        if ($result['status'] !== 'ready') {
            return $this->error(404);
        }

        return response()->json(['data' => ['items' => $result['items']]]);
    }

    private function error(int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $status === 401 ? 'UNAUTHENTICATED' : 'RFI_HISTORY_NOT_FOUND', 'message' => 'The requested Site RFI history is unavailable.', 'retryable' => false]], $status);
    }
}
