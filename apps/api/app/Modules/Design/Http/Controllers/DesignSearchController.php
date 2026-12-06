<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignSearch;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Searches the project's drawings, comments and transmittals the caller can already read. Query: q (2-100 characters). */
final class DesignSearchController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignSearch $search): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $q = $request->query('q');
        $query = is_string($q) ? trim(preg_replace('/\s+/u', ' ', $q) ?? '') : '';
        $length = mb_strlen($query);
        if (array_diff(array_keys($request->query()), ['q']) !== []
            || $length < DesignSearch::MIN_LENGTH || $length > DesignSearch::MAX_LENGTH) {
            return $this->error('VALIDATION_FAILED', 'Search for 2 to 100 characters.', 422);
        }

        $result = $search->search($user, strtolower($projectId), $query);
        if ($result['status'] !== 'available') {
            return $this->error('NOT_FOUND', 'Search is unavailable on this project.', 404);
        }

        return response()->json([
            'data' => ['projectId' => strtolower($projectId), 'query' => $query, ...$result['groups']],
            'meta' => ['correlationId' => (string) Str::uuid(), 'dataAsOf' => now()->toISOString()],
        ])->header('Cache-Control', 'private, no-store');
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
