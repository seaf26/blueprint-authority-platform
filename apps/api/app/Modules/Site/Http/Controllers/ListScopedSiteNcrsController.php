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
        $cursor = $request->query('cursor');
        if ($cursor !== null && (! is_string($cursor) || strlen($cursor) > 2048)) {
            return response()->json(['error' => ['code' => 'INVALID_CURSOR', 'message' => 'The Site NCR list cursor is invalid.', 'retryable' => false]], 400)
                ->header('Cache-Control', 'private, no-store');
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error();
        }
        $result = $list->execute($user, $contractId, $cursor);
        if ($result['status'] === 'invalid-cursor') {
            return response()->json(['error' => ['code' => 'INVALID_CURSOR', 'message' => 'The Site NCR list cursor is invalid.', 'retryable' => false]], 400)
                ->header('Cache-Control', 'private, no-store');
        }
        if ($result['status'] !== 'ready') {
            return $this->error();
        }

        return response()->json(['data' => ['items' => $result['items'], 'nextCursor' => $result['nextCursor']]])
            ->header('Cache-Control', 'private, no-store');
    }

    private function error(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'The requested Site NCR list is not available.', 'retryable' => false]], 404)
            ->header('Cache-Control', 'private, no-store');
    }
}
