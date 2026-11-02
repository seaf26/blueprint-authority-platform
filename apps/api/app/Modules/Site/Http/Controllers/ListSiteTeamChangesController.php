<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteTeamChangeQueue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListSiteTeamChangesController extends Controller
{
    public function __invoke(Request $request, string $contractId, SiteTeamChangeQueue $queue): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }

        $result = $queue->list($user, $contractId);
        if ($result['status'] === 'inaccessible') {
            return $this->notFound();
        }

        return response()->json([
            'data' => [
                'items' => $result['items'],
                'current_team' => $result['current_team'],
                'capabilities' => ['can_request' => $result['can_request'], 'can_review' => $result['can_review']],
            ],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toISOString()],
        ]);
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'CONTRACT_NOT_FOUND', 'message' => 'Contract not found.', 'retryable' => false]], 404);
    }
}
