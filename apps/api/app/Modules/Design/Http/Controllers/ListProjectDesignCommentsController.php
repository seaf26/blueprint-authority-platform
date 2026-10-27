<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\ListProjectDesignComments;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListProjectDesignCommentsController extends Controller
{
    public function __invoke(Request $request, string $projectId, ListProjectDesignComments $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json([
                'error' => ['code' => 'COMMENT_INBOX_NOT_AVAILABLE', 'message' => 'The Design comment inbox is unavailable.', 'retryable' => false],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
            ], 404);
        }

        $result = $list->forCurrentUser($user, $projectId, $request->query('page_size'), $request->query('cursor'));

        return match ($result['status']) {
            'available' => response()->json($result['body']),
            'invalid' => response()->json($result['body'], 400),
            default => response()->json($result['body'], 404),
        };
    }
}
