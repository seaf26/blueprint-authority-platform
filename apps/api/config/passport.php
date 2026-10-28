<?php

use App\Modules\IdentityAccess\Http\Middleware\RequireS256Pkce;

return [
    'middleware' => [RequireS256Pkce::class],
];
