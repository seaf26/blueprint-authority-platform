<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDisciplineLeadAssignmentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListDesignDisciplineLeadCandidatesController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignDisciplineLeadAssignmentService $assigner): JsonResponse
    {
        $meta = ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
        $user = $request->user();
        $result = $request->query() === [] && $user instanceof User ? $assigner->leadCandidates($user, $projectId) : ['status' => 'denied'];
        if ($result['status'] !== 'available') {
            return response()->json([
                'error' => ['code' => 'PROJECT_NOT_FOUND', 'message' => 'The requested Design configuration is unavailable.', 'retryable' => false],
                'meta' => $meta,
            ], 404);
        }

        return response()->json(['data' => ['project_id' => $projectId, 'disciplines' => $result['disciplines']], 'meta' => $meta])
            ->header('Cache-Control', 'private, no-store');
    }
}
