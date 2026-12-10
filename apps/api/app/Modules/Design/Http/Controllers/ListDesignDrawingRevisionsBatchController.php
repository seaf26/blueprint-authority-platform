<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\ListDesignDrawingRevisions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Revision histories for several drawings in one request (design.yaml listPermittedDesignDrawingRevisionsBatch).
 * Each drawing goes through exactly the same check as the single-drawing endpoint; this only saves round trips.
 */
final class ListDesignDrawingRevisionsBatchController extends Controller
{
    private const MAX_DRAWINGS = 200;

    private const UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

    public function __invoke(Request $request, string $projectId, ListDesignDrawingRevisions $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json([
                'error' => ['code' => 'UNAUTHENTICATED', 'message' => 'Sign in again.', 'retryable' => false],
                'meta' => $this->meta(),
            ], 401);
        }

        $raw = $request->query('drawing_ids');
        $ids = is_string($raw) && $raw !== '' ? explode(',', $raw) : [];
        $valid = $ids !== []
            && count($ids) <= self::MAX_DRAWINGS
            && count(array_unique(array_map('strtolower', $ids))) === count($ids)
            && array_filter($ids, static fn (string $id): bool => preg_match(self::UUID, $id) !== 1) === [];
        if (! $valid) {
            return response()->json([
                'error' => ['code' => 'INVALID_DRAWING_IDS', 'message' => 'Give 1 to 200 distinct drawing identifiers.', 'retryable' => false],
                'meta' => $this->meta(),
            ], 422);
        }

        $drawings = [];
        foreach ($ids as $drawingId) {
            $result = $list->forCurrentUser($user, $projectId, $drawingId);
            $drawings[] = ['drawing_id' => $drawingId, 'available' => $result !== null, 'revisions' => $result];
        }

        return response()->json(['data' => ['project_id' => $projectId, 'drawings' => $drawings], 'meta' => $this->meta()]);
    }

    /** @return array{correlation_id: string, data_as_of: string, source_version: int} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }
}
