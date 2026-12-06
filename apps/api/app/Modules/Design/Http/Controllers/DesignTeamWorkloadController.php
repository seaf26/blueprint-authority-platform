<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignTeamWorkload;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Stitch team workload: the caller's own company's people on this project; managers only (owner decision 2026-12-06). */
final class DesignTeamWorkloadController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignTeamWorkload $workload): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if ($request->query() !== []) {
            return $this->error('VALIDATION_FAILED', 'This list takes no query parameters.', 422);
        }

        $result = $workload->read($user, strtolower($projectId));
        if ($result['status'] === 'not-found') {
            return $this->error('NOT_FOUND', 'Team workload is unavailable on this project.', 404);
        }
        if ($result['status'] === 'denied') {
            return $this->error('FORBIDDEN', 'Only your company\'s managers can see the team workload.', 403);
        }

        return response()->json([
            'data' => $result['workload'],
            'meta' => ['correlationId' => (string) Str::uuid(), 'dataAsOf' => now()->toISOString()],
        ])->header('Cache-Control', 'private, no-store');
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
