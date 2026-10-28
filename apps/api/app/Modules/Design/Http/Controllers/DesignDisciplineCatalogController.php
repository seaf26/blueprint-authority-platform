<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDisciplineCatalog;
use App\Modules\Design\Services\DesignWorkspaceAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class DesignDisciplineCatalogController extends Controller
{
    public function __invoke(
        Request $request,
        string $projectId,
        DesignWorkspaceAccess $access,
        DesignDisciplineCatalog $catalog,
    ): JsonResponse {
        $user = $request->user();
        $visibleDisciplines = $user instanceof User ? $access->visibleDisciplinesForCurrentUser($user, $projectId) : [];
        if ($visibleDisciplines === []) {
            return response()->json([
                'error' => [
                    'code' => 'PROJECT_NOT_FOUND',
                    'message' => 'Project not found.',
                    'retryable' => false,
                ],
                'meta' => [
                    'correlation_id' => (string) Str::uuid(),
                    'data_as_of' => now()->toIso8601String(),
                    'source_version' => 1,
                ],
            ], 404);
        }

        return response()->json([
            'data' => [
                'kind' => 'catalog',
                'project_id' => $projectId,
                'disciplines' => array_values(array_filter(
                    $catalog->all(),
                    static fn (array $discipline): bool => in_array($discipline['code'], $visibleDisciplines, true),
                )),
            ],
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => now()->toIso8601String(),
                'source_version' => 1,
            ],
        ]);
    }
}
