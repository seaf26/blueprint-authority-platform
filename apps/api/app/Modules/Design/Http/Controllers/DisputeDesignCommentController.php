<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignCommentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class DisputeDesignCommentController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $commentId, DesignCommentService $comments): JsonResponse
    {
        $input = $request->validate([
            'commandId' => ['required', 'uuid'],
            'commandType' => ['required', 'in:design.comment.dispute'],
            'target.recordType' => ['required', 'in:design.comment'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'explanation' => ['required', 'string', 'min:1', 'max:10000'],
        ]);
        if ($input['target']['recordId'] !== $commentId || trim($input['explanation']) === '') {
            return $this->error('COMMENT_TARGET_OR_EXPLANATION_INVALID', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('COMMENT_NOT_AVAILABLE', 404);
        }

        $result = $comments->dispute($user, $projectId, $commentId, [
            'command_id' => $input['commandId'],
            'expected_record_version' => (int) $input['expectedConcurrencyVersion'],
            'expected_business_version' => (int) $input['target']['businessVersion'],
            'explanation' => $input['explanation'],
        ]);

        return match ($result['status']) {
            'disputed' => response()->json(['data' => ['comment' => $result['comment']], 'meta' => $this->meta()], 201),
            'replayed' => response()->json(['data' => ['comment' => $result['comment']], 'meta' => $this->meta()]),
            'inaccessible' => $this->error('COMMENT_NOT_AVAILABLE', 404),
            'denied' => $this->error('COMMENT_ACTION_NOT_ALLOWED', 403),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            'stale' => $this->error('COMMENT_VERSION_STALE', 409),
            'correction-ineligible' => $this->error('CORRECTION_REVISION_NOT_AVAILABLE', 422),
            'response-incomplete' => $this->error('COMMENT_RESPONSE_REQUIRED', 422),
            'assignment-unavailable' => $this->error('COMMENT_ENGINEER_UNAVAILABLE', 422),
            default => $this->error('COMMENT_DISPUTE_INVALID', 422),
        };
    }

    /** @return array<string,mixed> */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => 'The requested Design comment operation is unavailable.', 'retryable' => $status === 409],
            'meta' => $this->meta(),
        ], $status);
    }
}
