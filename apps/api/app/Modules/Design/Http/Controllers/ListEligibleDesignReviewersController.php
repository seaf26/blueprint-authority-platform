<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignTransmittalService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListEligibleDesignReviewersController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignTransmittalService $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $result = $service->eligibleReviewers($user, $projectId);
        if ($result['status'] === 'denied') {
            return $this->error('FORBIDDEN', 'Current Owner Document Controller access is required.', 403);
        }
        if ($result['status'] !== 'available') {
            return $this->error('NOT_FOUND', 'The project reviewer list is unavailable.', 404);
        }

        return response()->json([
            'data' => ['projectId' => $projectId, 'reviewers' => $result['reviewers']],
            'meta' => [
                'correlationId' => (string) Str::uuid(),
                'dataAsOf' => now()->toISOString(),
                'sourceVersion' => 1,
            ],
        ]);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
