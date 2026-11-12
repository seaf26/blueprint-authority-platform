<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ListMyTenderOpenings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListMyTenderOpeningsController extends Controller
{
    public function __invoke(Request $request, ListMyTenderOpenings $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $result = $list->execute($user);
        if ($result['status'] === 'denied') {
            return $this->error('FORBIDDEN', 'A current Owner account is required.', 403);
        }

        return $this->privateResponse(response()->json([
            'data' => $result['data'],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ]));
    }

    private function privateResponse(JsonResponse $response): JsonResponse
    {
        return $response->header('Cache-Control', 'private, no-store');
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return $this->privateResponse(response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => false],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status));
    }
}
