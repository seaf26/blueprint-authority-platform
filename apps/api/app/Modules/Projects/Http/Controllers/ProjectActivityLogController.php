<?php

namespace App\Modules\Projects\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Projects\Services\ProjectActivityLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Stitch S15: read-only project activity log. Query: phase (optional), before (cursor from the previous page), actor=me (only the caller's own actions). */
final class ProjectActivityLogController extends Controller
{
    public function __invoke(Request $request, string $projectId, ProjectActivityLog $log): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $unknown = array_diff(array_keys($request->query()), ['phase', 'before', 'actor']);
        $phase = $request->query('phase');
        $before = $request->query('before');
        $actor = $request->query('actor');
        if ($unknown !== []
            || ($phase !== null && (! is_string($phase) || ! in_array($phase, ProjectActivityLog::PHASES, true)))
            || ($before !== null && ! is_string($before))
            || ($actor !== null && $actor !== 'me')) {
            return $this->error('INVALID_REQUEST', 'Only phase, before and actor=me are accepted.', 422);
        }

        $result = $log->read($user, $projectId, $phase, $before, $actor === 'me');
        if ($result['status'] === 'invalid-cursor') {
            return $this->error('INVALID_REQUEST', 'The page cursor is not valid.', 422);
        }
        if ($result['status'] !== 'available') {
            return $this->error('NOT_FOUND', 'The project activity log is unavailable.', 404);
        }

        return response()->json([
            'data' => [
                'projectId' => $projectId,
                'viewerSide' => $result['viewerSide'],
                'items' => $result['items'],
                'nextCursor' => $result['nextCursor'],
            ],
            'meta' => [
                'correlationId' => (string) Str::uuid(),
                'dataAsOf' => now()->toISOString(),
                'sourceVersion' => 1,
            ],
        ]);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
