<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ListTenderClarifications;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListTenderClarificationsController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ListTenderClarifications $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $list->execute($user, $tenderId);
        if ($result['status'] !== 'ready') {
            return $this->error('TENDER_NOT_FOUND', 'Tender clarification inbox not found.', 404);
        }

        return response()->json(['data' => $result['data'], 'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()]]);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false], 'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()]], $status);
    }
}
