<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDependencyService;
use App\Modules\Design\Services\DesignWorkspaceAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListDesignDependenciesController extends Controller
{
    public function __invoke(
        Request $request,
        string $projectId,
        DesignWorkspaceAccess $access,
        DesignDependencyService $dependencies,
    ): JsonResponse {
        $user = $request->user();
        $visibleDisciplines = $user instanceof User ? $access->visibleDisciplinesForCurrentUser($user, $projectId) : [];
        if (! $user instanceof User || $visibleDisciplines === []) {
            return response()->json([
                'error' => ['code' => 'PROJECT_NOT_FOUND', 'message' => 'Project not found.', 'retryable' => false],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
            ], 404);
        }

        return response()->json([
            'data' => [
                'project_id' => $projectId,
                'dependencies' => $dependencies->listForProject($user, $projectId, $visibleDisciplines),
                'recordable_pairs' => $dependencies->recordablePairs($user, $projectId),
            ],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ]);
    }
}
