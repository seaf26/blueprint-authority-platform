<?php

namespace App\Modules\IdentityAccess\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RequireS256Pkce
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        $authorizationPath = trim((string) config('passport.path', 'oauth'), '/').'/authorize';

        if ($request->isMethod('GET') && $request->decodedPath() === $authorizationPath
            && ($request->query('code_challenge_method') !== 'S256' || ! is_string($request->query('code_challenge')))) {
            return $this->invalidPkceMethod();
        }

        return $next($request);
    }

    private function invalidPkceMethod(): JsonResponse
    {
        return response()->json([
            'error' => 'invalid_request',
            'error_description' => 'Authorization Code requests must use PKCE S256.',
        ], 400);
    }
}
