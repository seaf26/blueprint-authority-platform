<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\ListDesignCeoDecisionQueue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListDesignCeoDecisionQueueController extends Controller
{
    public function __invoke(Request $request, string $projectId, ListDesignCeoDecisionQueue $list): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $list->forCurrentUser($user, $projectId) : null;
        $meta = ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];

        if ($result === null) {
            return response()->json([
                'error' => ['code' => 'PROJECT_NOT_FOUND', 'message' => 'Project not found.', 'retryable' => false],
                'meta' => $meta,
            ], 404);
        }

        return response()->json(['data' => $result, 'meta' => $meta]);
    }
}
