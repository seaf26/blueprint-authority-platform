<?php

namespace App\Modules\IdentityAccess\Services;

use Illuminate\Http\Request;

/**
 * Spec 349 phase 5. Browsers reach the API through the web app, so every public request arrives from the web server's
 * own address and a per-address limit would be shared by all users. The web app passes the real visitor address, and
 * it is believed only when the request also carries the BFF shared secret; anyone else is judged by the connection.
 */
final class ClientAddress
{
    public static function of(Request $request): string
    {
        $secret = config('identity_access.bff.shared_secret');
        $provided = $request->header('X-Identity-Bff-Secret');
        $claimed = $request->header('X-Client-Address');
        if (is_string($secret) && $secret !== '' && is_string($provided) && hash_equals($secret, $provided)
            && is_string($claimed) && filter_var($claimed, FILTER_VALIDATE_IP) !== false) {
            return $claimed;
        }

        return (string) $request->ip();
    }
}
