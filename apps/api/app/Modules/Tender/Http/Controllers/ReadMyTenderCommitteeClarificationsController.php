<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ReadMyTenderCommitteeClarifications;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadMyTenderCommitteeClarificationsController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ReadMyTenderCommitteeClarifications $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED', 'message' => 'Authentication is required.', 'retryable' => false]], 401);
        }

        $outcome = $service->execute($user, $tenderId);

        return match ($outcome['status']) {
            'ready' => response()->json([
                'data' => $outcome['records'],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
            ]),
            'inaccessible' => response()->json(['error' => ['code' => 'TENDER_NOT_FOUND', 'message' => 'The Tender package is unavailable.', 'retryable' => false]], 404),
            default => response()->json(['error' => ['code' => 'FORBIDDEN', 'message' => 'The current actor is not permitted to view bidder clarifications.', 'retryable' => false]], 403),
        };
    }
}
