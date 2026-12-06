<?php

namespace App\Modules\ProjectNotifications\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ProjectNotifications\Services\DailyDigests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** The caller's own daily digest switch (owner decision 2026-12-06: opt-in, off until turned on). */
final class DailyDigestPreferenceController extends Controller
{
    public function show(Request $request, DailyDigests $digests): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $digests->preference($user);
        if ($result['status'] !== 'available') {
            return $this->error('NOT_FOUND', 'No active company account.', 404);
        }

        return $this->ok($result['preference']);
    }

    public function update(Request $request, DailyDigests $digests): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        if ($keys !== ['enabled', 'expected_record_version'] || ! is_bool($input['enabled'])
            || ! is_int($input['expected_record_version']) || $input['expected_record_version'] < 0) {
            return $this->error('VALIDATION_FAILED', 'Send enabled (true or false) and expected_record_version.', 422);
        }
        $result = $digests->setPreference($user, $input['enabled'], $input['expected_record_version']);
        if ($result['status'] === 'not-found') {
            return $this->error('NOT_FOUND', 'No active company account.', 404);
        }
        if ($result['status'] === 'conflict') {
            return $this->error('PREFERENCE_VERSION_CONFLICT', 'The setting changed since you loaded it. Refresh and try again.', 409);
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
