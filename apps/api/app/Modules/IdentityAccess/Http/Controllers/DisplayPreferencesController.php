<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\DisplayPreferences;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** The caller's own dashboard look (owner decision 2026-12-08: saved to the account, follows the person). */
final class DisplayPreferencesController extends Controller
{
    public function show(Request $request, DisplayPreferences $preferences): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $preferences->read($user);
        if ($result['status'] !== 'available') {
            return $this->error('NOT_FOUND', 'No active company account.', 404);
        }

        return $this->ok($result['preference']);
    }

    public function update(Request $request, DisplayPreferences $preferences): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $input = $request->json()->all();
        $changes = $input['preferences'] ?? null;
        if (array_keys($input) !== ['preferences'] || ! is_array($changes) || $changes === [] || array_is_list($changes)) {
            return $this->error('VALIDATION_FAILED', 'Send preferences as an object of known keys.', 422);
        }
        foreach ($changes as $key => $value) {
            if (! in_array($key, DisplayPreferences::KEYS, true) || ! is_string($value)
                || preg_match(DisplayPreferences::VALUE_PATTERN, $value) !== 1) {
                return $this->error('VALIDATION_FAILED', 'Unknown preference or value.', 422);
            }
        }
        $result = $preferences->save($user, $changes);
        if ($result['status'] === 'not-found') {
            return $this->error('NOT_FOUND', 'No active company account.', 404);
        }

        return $this->ok($result['preference']);
    }

    /** @param array<string,mixed> $preference */
    private function ok(array $preference): JsonResponse
    {
        return response()->json([
            'data' => $preference,
            'meta' => ['correlationId' => (string) Str::uuid(), 'dataAsOf' => now()->toISOString()],
        ])->header('Cache-Control', 'private, no-store');
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
