<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ListTenderOpportunities;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListTenderOpportunitiesController extends Controller
{
    public function __invoke(Request $request, ListTenderOpportunities $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $result = $list->execute($user);
        if ($result['status'] === 'denied') {
            return $this->error('FORBIDDEN', 'Current Contractor authority is required.', 403);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('SOURCE_UNAVAILABLE', 'Tender qualification requirements are unavailable.', 503);
        }

        return response()->json([
            'data' => $result['items'] ?? [],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ]);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => false],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
