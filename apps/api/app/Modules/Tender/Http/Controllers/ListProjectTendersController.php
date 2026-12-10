<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ListProjectTenders;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListProjectTendersController extends Controller
{
    public function __invoke(Request $request, string $projectId, ListProjectTenders $list): JsonResponse
    {
        $meta = ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()];
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED', 'retryable' => false], 'meta' => $meta], 401);
        }
        $result = $list->execute($user, $projectId);

        return $result['status'] === 'ready'
            ? response()->json(['data' => $result['data'], 'meta' => $meta])->header('Cache-Control', 'private, no-store')
            : response()->json(['error' => ['code' => 'PROJECT_NOT_FOUND', 'retryable' => false], 'meta' => $meta], 404);
    }
}
