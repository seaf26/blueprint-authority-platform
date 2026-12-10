<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignCommentAnchor;
use App\Modules\Design\Services\DesignCommentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class RaiseDesignCommentController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $revisionId, DesignCommentService $comments): JsonResponse
    {
        $input = $request->validate([
            'commandId' => ['required', 'uuid'],
            'classification' => ['required', 'string', Rule::in(['major', 'minor'])],
            'text' => ['required', 'string', 'min:1', 'max:10000'],
            // Optional spot on the drawing (the drawing viewer's own point), as for site notes.
            'anchor' => ['nullable', 'array:x,y,z'],
            'anchor.x' => ['required_with:anchor', 'numeric', 'between:-1000000000,1000000000'],
            'anchor.y' => ['required_with:anchor', 'numeric', 'between:-1000000000,1000000000'],
            'anchor.z' => ['required_with:anchor', 'numeric', 'between:-1000000000,1000000000'],
        ]);
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('REVISION_NOT_AVAILABLE', 404);
        }

        $result = $comments->raise($user, $projectId, $revisionId, [
            'command_id' => $input['commandId'],
            'classification' => $input['classification'],
            'text' => $input['text'],
            'anchor' => DesignCommentAnchor::fromInput($input['anchor'] ?? null),
        ]);

        return match ($result['status']) {
            'raised' => response()->json(['data' => ['comment' => $result['comment']], 'meta' => $this->meta()], 201),
            'replayed' => response()->json(['data' => ['comment' => $result['comment']], 'meta' => $this->meta()]),
            'frozen' => $this->error('DISCIPLINE_FROZEN', 409),
            'denied' => $this->error('COMMENT_ACTION_NOT_ALLOWED', 403),
            'inaccessible' => $this->error('REVISION_NOT_AVAILABLE', 404),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            default => $this->error('COMMENT_INVALID', 422),
        };
    }

    /** @return array<string, mixed> */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => 'The requested Design comment operation is unavailable.', 'retryable' => false],
            'meta' => $this->meta(),
        ], $status);
    }
}
