<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignCommentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ShowDesignCommentController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $commentId, DesignCommentService $comments): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error();
        }

        $result = $comments->show($user, $projectId, $commentId);
        if ($result['status'] !== 'available') {
            return $this->error();
        }

        return response()->json([
            'data' => ['comment' => $result['comment'], 'context' => $this->context($projectId, $result['comment'])],
            'meta' => $this->meta(),
        ]);
    }

    /**
     * Owner request 16 Dec 2026: the comment page shows people's names, revision codes and the drawing title
     * instead of record IDs. Only labels for accounts and revisions the comment itself already names.
     *
     * @param  array<string, mixed>  $comment
     * @return array{people: array<string, string>, revisionCodes: array<string, string>, drawingTitle: string|null}
     */
    private function context(string $projectId, array $comment): array
    {
        $accountIds = array_merge(
            [$comment['authorCustomerAccountId'] ?? null, $comment['assignedReviewerCustomerAccountId'] ?? null, $comment['assignedEngineerCustomerAccountId'] ?? null],
            array_column($comment['responses'] ?? [], 'authorCustomerAccountId'),
            array_column($comment['history'] ?? [], 'actorCustomerAccountId'),
        );
        $accountIds = array_values(array_unique(array_filter($accountIds, 'is_string')));
        $revisionIds = array_merge(
            [$comment['revisionId'] ?? null, $comment['latestCorrectingRevisionId'] ?? null],
            array_column($comment['responses'] ?? [], 'correctingRevisionId'),
        );
        $revisionIds = array_values(array_unique(array_filter($revisionIds, 'is_string')));
        $drawingId = is_string($comment['drawingId'] ?? null) ? $comment['drawingId'] : null;

        return [
            'people' => $accountIds === [] ? [] : DB::table('customer_accounts')->whereIn('id', $accountIds)->pluck('label', 'id')->map(fn ($label) => (string) $label)->all(),
            'revisionCodes' => $revisionIds === [] || $drawingId === null ? [] : DB::table('design_drawing_revisions')
                ->where('drawing_id', $drawingId)->whereIn('id', $revisionIds)->pluck('revision_code', 'id')->map(fn ($code) => (string) $code)->all(),
            'drawingTitle' => $drawingId === null ? null : DB::table('design_drawings')->where('project_id', $projectId)->where('id', $drawingId)->value('title'),
        ];
    }

    /** @return array<string, mixed> */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }

    private function error(): JsonResponse
    {
        return response()->json([
            'error' => ['code' => 'COMMENT_NOT_AVAILABLE', 'message' => 'The requested Design comment is unavailable.', 'retryable' => false],
            'meta' => $this->meta(),
        ], 404);
    }
}
