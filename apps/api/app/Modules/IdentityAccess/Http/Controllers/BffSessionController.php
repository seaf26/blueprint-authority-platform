<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\BffSessionStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Passport\AccessToken;
use Laravel\Passport\Passport;

final class BffSessionController extends Controller
{
    public function create(Request $request, BffSessionStore $sessions): JsonResponse
    {
        $data = $request->validate([
            'opaque_handle' => ['required', 'string', 'min:43', 'max:128'],
            'access_token' => ['required', 'string', 'max:16384'],
            'refresh_token' => ['required', 'string', 'max:16384'],
            'access_token_expires_at' => ['required', 'date'],
            'refresh_token_expires_at' => ['nullable', 'date'],
        ]);
        $user = $request->user();
        $currentToken = $user instanceof User ? $user->token() : null;

        if (! $currentToken instanceof AccessToken) {
            abort(401);
        }

        $sessions->put(
            $data['opaque_handle'],
            $currentToken->oauth_access_token_id,
            $data['access_token'],
            $data['refresh_token'],
            now()->parse($data['access_token_expires_at']),
            isset($data['refresh_token_expires_at']) ? now()->parse($data['refresh_token_expires_at']) : null,
        );

        return response()->json([], 201);
    }

    public function show(string $opaqueHandle, BffSessionStore $sessions): JsonResponse
    {
        $session = $sessions->find($opaqueHandle);

        if ($session === null) {
            abort(404);
        }

        return response()->json(['active' => true]);
    }

    public function credentials(string $opaqueHandle, BffSessionStore $sessions): JsonResponse
    {
        $session = $sessions->credentialsForRefresh($opaqueHandle);

        if ($session === null) {
            abort(404);
        }

        return response()->json($session);
    }

    public function update(Request $request, string $opaqueHandle, BffSessionStore $sessions): JsonResponse
    {
        $data = $request->validate([
            'expected_refresh_token' => ['required', 'string', 'max:16384'],
            'access_token_id' => ['required', 'string'],
            'access_token' => ['required', 'string', 'max:16384'],
            'refresh_token' => ['required', 'string', 'max:16384'],
            'access_token_expires_at' => ['required', 'date'],
            'refresh_token_expires_at' => ['nullable', 'date'],
        ]);
        $replacementToken = Passport::token()->newQuery()->find($data['access_token_id']);

        if ($replacementToken === null || $replacementToken->revoked || $replacementToken->expires_at?->isPast()) {
            abort(422);
        }

        if (! $sessions->rotate(
            $opaqueHandle,
            $data['expected_refresh_token'],
            $data['access_token_id'],
            $data['access_token'],
            $data['refresh_token'],
            now()->parse($data['access_token_expires_at']),
            isset($data['refresh_token_expires_at']) ? now()->parse($data['refresh_token_expires_at']) : null,
        )) {
            return response()->json(['error' => 'stale_session'], 409);
        }

        return response()->json();
    }

    public function destroy(string $opaqueHandle, BffSessionStore $sessions): JsonResponse
    {
        $sessions->destroy($opaqueHandle);

        return response()->json();
    }
}
