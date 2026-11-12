<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\ReadManageableScopedAccessGrants;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class ReadManageableScopedAccessGrantsController extends Controller
{
    public function __invoke(Request $request, ReadManageableScopedAccessGrants $read): JsonResponse
    {
        $after = $request->query('after');
        if ($request->query->count() > 1 || ($after !== null && (! is_string($after) || ! Str::isUuid($after)))) {
            throw ValidationException::withMessages(['query' => ['Only a valid after cursor is accepted.']]);
        }

        $user = $request->user();
        if (! $user instanceof User) {
            return $this->unavailable();
        }

        $result = $read->execute($user, $after);
        if ($result['status'] !== 'ready') {
            return $this->unavailable();
        }

        return response()->json([
            'data' => ['items' => $result['items']],
            'page' => ['next_cursor' => $result['nextCursor']],
            'meta' => $result['meta'],
        ])->header('Cache-Control', 'private, no-store');
    }

    private function unavailable(): JsonResponse
    {
        return response()->json([
            'error' => ['code' => 'GRANTS_UNAVAILABLE', 'message' => 'No manageable grants are available.', 'retryable' => false],
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => now()->utc()->toIso8601String(),
                'source_version' => 1,
            ],
        ], 403)->header('Cache-Control', 'private, no-store');
    }
}
