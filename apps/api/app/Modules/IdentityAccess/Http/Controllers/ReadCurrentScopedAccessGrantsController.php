<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\ReadCurrentScopedAccessGrants;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadCurrentScopedAccessGrantsController extends Controller
{
    public function __invoke(Request $request, ReadCurrentScopedAccessGrants $read): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNSUPPORTED_PRINCIPAL', 'This principal is not supported.', 403);
        }

        $result = $read->execute($user);
        if ($result['status'] !== 'ready') {
            return $this->error('UNSUPPORTED_PRINCIPAL', 'This principal is not supported.', 403);
        }

        return response()->json(['data' => ['items' => $result['grants']], 'meta' => $result['meta']])
            ->header('Cache-Control', 'private, no-store');
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => false],
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => now()->utc()->toIso8601String(),
                'source_version' => 1,
            ],
        ], $status)
            ->header('Cache-Control', 'private, no-store');
    }
}
