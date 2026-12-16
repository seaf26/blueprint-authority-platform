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
    'two_step' => [
        /*
         * Owner decision 16 Dec 2026: no mail provider yet, so nobody is asked for an emailed code and every account
         * signs in with its password alone. Set TWO_STEP_ENABLED=true once real email is set up; the rules below
         * (own choice, company requirement, platform administrators) then apply again.
         */
        'enabled' => (bool) env('TWO_STEP_ENABLED', false),
        /*
         * Spec 349: members of the Platform company always need the emailed second step. Only a local or test
         * environment may switch this off (TWO_STEP_PLATFORM_REQUIRED=false); production leaves it on.
         */
        'platform_admins_required' => (bool) env('TWO_STEP_PLATFORM_REQUIRED', true),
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
