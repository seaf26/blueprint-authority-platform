<?php

namespace App\Modules\IdentityAccess\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RequireBffSharedSecret
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        $configured = config('identity_access.bff.shared_secret');
        $provided = $request->header('X-Identity-Bff-Secret');

        if (! is_string($configured) || $configured === '' || ! is_string($provided) || ! hash_equals($configured, $provided)) {
            abort(403);
        }

        return $next($request);
    }
}
