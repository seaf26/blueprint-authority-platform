<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Contracts\Services\ListScopedContracts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListScopedContractsController extends Controller
{
    public function __invoke(Request $request, string $projectId, ListScopedContracts $contracts): JsonResponse
    {
        $result = $contracts->execute($request->user(), $projectId);
        if ($result === null) {
            return response()->json(['error' => ['code' => 'PROJECT_NOT_FOUND', 'message' => 'The project was not found.', 'retryable' => false]], 404);
        }

        return response()->json(['data' => $result, 'meta' => ['data_as_of' => now()->toISOString()]]);
    }
}
