<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignCommentService;
use Illuminate\Http\JsonResponse;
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

        return response()->json(['data' => ['comment' => $result['comment']], 'meta' => $this->meta()]);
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
