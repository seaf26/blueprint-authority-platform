<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\ListProjectDesignDrawings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListProjectDesignDrawingsController extends Controller
{
    public function __invoke(Request $request, string $projectId, ListProjectDesignDrawings $list): JsonResponse
    {
        $user = $request->user();
        $drawings = $user instanceof User ? $list->forCurrentUser($user, $projectId) : null;

        if ($drawings === null) {
            return response()->json([
                'error' => ['code' => 'PROJECT_NOT_FOUND', 'message' => 'Project not found.', 'retryable' => false],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
            ], 404);
        }

        return response()->json([
            'data' => ['project_id' => $projectId, 'drawings' => $drawings],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ]);
    }
}
