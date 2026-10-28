<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDisciplineFreezeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class DesignTenderReadinessController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignDisciplineFreezeService $service): JsonResponse
    {
        $user = $request->user();
        $readiness = $user instanceof User ? $service->tenderReadiness($user, $projectId) : null;
        if ($readiness === null) {
            return response()->json([
                'error' => ['code' => 'PROJECT_NOT_FOUND', 'message' => 'Project not found.', 'retryable' => false],
                'meta' => $this->meta(),
            ], 404);
        }

        return response()->json(['data' => $readiness, 'meta' => $this->meta()]);
    }

    /** @return array{correlation_id:string,data_as_of:string,source_version:int} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }
}
