<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ReadSiteGradeDisputeHistory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadSiteGradeDisputeHistoryController extends Controller
{
    public function __invoke(Request $request, string $gradeDisputeId, ReadSiteGradeDisputeHistory $history): JsonResponse
    {
        $user = $request->user();
        $projectId = $request->query('projectId');
        $contractId = $request->query('contractId');
        if (! $user instanceof User || ! is_string($projectId) || ! is_string($contractId)) {
            return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'The authorized dispute was not found.', 'retryable' => false]], 404);
        }
        $result = $history->read($user, $gradeDisputeId, $projectId, $contractId);

        return $result['status'] === 'ready'
            ? response()->json(['data' => $result['history'], 'meta' => ['data_as_of' => now()->toISOString()]])->header('Cache-Control', 'no-store, private')
            : response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'The authorized dispute was not found.', 'retryable' => false]], 404);
    }
}
