<?php

return [
    'passport' => [
        /*
         * Production must set both values explicitly after owner review. The
         * non-production fallbacks only keep local and test flows short-lived.
         */
        'access_token_ttl_minutes' => env('IDENTITY_ACCESS_ACCESS_TOKEN_TTL_MINUTES'),
        'refresh_token_ttl_minutes' => env('IDENTITY_ACCESS_REFRESH_TOKEN_TTL_MINUTES'),
    ],
    'bff' => [
        'shared_secret' => env('IDENTITY_ACCESS_BFF_SHARED_SECRET'),
    ],
    'onboarding' => [
        // Public origin of the web app; invitation and password-reset links point here.
        'web_url' => env('WEB_APP_URL', 'http://localhost:3000'),
        'invitation_ttl_hours' => (int) env('IDENTITY_ACCESS_INVITATION_TTL_HOURS', 72),
    ],
];
