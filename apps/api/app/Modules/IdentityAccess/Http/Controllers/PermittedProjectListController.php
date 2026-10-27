<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\ListPermittedProjects;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class PermittedProjectListController extends Controller
{
    public function __invoke(Request $request, ListPermittedProjects $projects): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json([
                'error' => ['code' => 'UNSUPPORTED_PRINCIPAL', 'message' => 'This principal is not supported.', 'retryable' => false],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
            ], 403);
        }

        try {
            $result = $projects->execute($user, $request);
        } catch (QueryException) {
            $result = $projects->unavailable();
        }

        return response()->json($result['body'], $result['status']);
    }
}
