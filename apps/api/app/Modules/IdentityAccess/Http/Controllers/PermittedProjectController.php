<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Projects\ProjectReadReference;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class PermittedProjectController extends Controller
{
    public function __invoke(
        Request $request,
        string $projectId,
        CurrentCustomerAuthority $authority,
        ProjectReadReferenceReader $projects,
    ): JsonResponse {
        $user = $request->user();
        $project = $user instanceof User && $authority->canReadProject($user, $projectId)
            ? $projects->find($projectId)
            : null;

        if ($project === null) {
            return $this->notFound();
        }

        return response()->json([
            'data' => $this->projectData($project),
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => now()->toIso8601String(),
                'source_version' => $project->recordVersion,
            ],
        ]);
    }

    private function notFound(): JsonResponse
    {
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

    /** @return array{id: string, label: string, record_version: int} */
    private function projectData(ProjectReadReference $project): array
    {
        return [
            'id' => $project->id,
            'label' => $project->label,
            'record_version' => $project->recordVersion,
        ];
    }
}
