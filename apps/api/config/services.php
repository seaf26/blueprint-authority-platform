<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'paymob' => [
        'hmac_secret' => env('PAYMOB_HMAC_SECRET'),
    ],

    // Autodesk Platform Services viewer for Design CAD drawings (spec 300).
    // Disabled by default: with any value unset nothing is sent to Autodesk and no viewer action is offered.
    'autodesk' => [
        'enabled' => filter_var(env('AUTODESK_VIEWER_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
        'client_id' => env('AUTODESK_CLIENT_ID'),
        'client_secret' => env('AUTODESK_CLIENT_SECRET'),
        'bucket' => env('AUTODESK_BUCKET'),
        'region' => env('AUTODESK_REGION', 'US'),
        'base_url' => env('AUTODESK_BASE_URL', 'https://developer.api.autodesk.com'),
    ],

];
