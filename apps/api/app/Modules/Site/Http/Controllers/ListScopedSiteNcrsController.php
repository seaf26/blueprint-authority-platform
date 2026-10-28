<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ListScopedSiteNcrs;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListScopedSiteNcrsController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListScopedSiteNcrs $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error();
        }
        $result = $list->execute($user, $contractId);
        if ($result['status'] !== 'ready') {
            return $this->error();
        }

        return response()->json(['data' => ['items' => $result['items']]]);
    }

    private function error(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'The requested Site NCR list is not available.', 'retryable' => false]], 404);
    }
}
