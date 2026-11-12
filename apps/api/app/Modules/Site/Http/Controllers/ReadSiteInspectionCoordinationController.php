<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteInspectionCoordination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadSiteInspectionCoordinationController extends Controller
{
    public function __invoke(Request $request, string $projectId, SiteInspectionCoordination $coordination): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }
        $result = $coordination->list($user, $projectId);
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        return response()->json([
            'data' => ['overlaps' => $result['overlaps'], 'decisions' => $result['decisions']],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toISOString()],
        ]);
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'PROJECT_NOT_FOUND', 'message' => 'Project not found.', 'retryable' => false]], 404);
    }
}
