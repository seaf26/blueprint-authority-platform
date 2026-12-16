<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDrawingApprovers;
use App\Modules\Design\Services\ListDesignDrawingRevisions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class ListDesignDrawingRevisionsController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $drawingId, ListDesignDrawingRevisions $list, DesignDrawingApprovers $approvers): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $list->forCurrentUser($user, $projectId, $drawingId) : null;

        if ($result === null) {
            return response()->json([
                'error' => ['code' => 'DRAWING_NOT_FOUND', 'message' => 'Drawing not found.', 'retryable' => false],
                'meta' => $this->meta(),
            ], 404);
        }

        // Owner request 16 Dec 2026: who sends, receives, signs off and approves this drawing, by name.
        $discipline = (string) DB::table('design_drawings')->where('project_id', $projectId)->where('id', $drawingId)->value('discipline');
        $names = $approvers->forDrawing($projectId, $discipline, array_values(array_map(fn ($item) => (string) $item['revision_id'], $result['revisions'])));
        foreach ($result['revisions'] as $index => $item) {
            $result['revisions'][$index]['assigned_reviewers'] = $names['assigned'][$item['revision_id']] ?? [];
        }
        unset($names['assigned']);
        $result['approvers'] = $names;

        return response()->json(['data' => $result, 'meta' => $this->meta()]);
    }

    /** @return array{correlation_id: string, data_as_of: string, source_version: int} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }
}
