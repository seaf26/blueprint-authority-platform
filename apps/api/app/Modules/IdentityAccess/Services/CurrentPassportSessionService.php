<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use Illuminate\Database\DatabaseManager;
use Laravel\Passport\AccessToken;
use Laravel\Passport\Passport;

final readonly class CurrentPassportSessionService
{
    public function __construct(private DatabaseManager $database) {}

    public function revoke(User $user): bool
    {
        $currentAccessToken = $user->token();

        if (! $currentAccessToken instanceof AccessToken) {
            return false;
        }

        $accessTokenId = $currentAccessToken->oauth_access_token_id;

        $accessToken = Passport::token()->newQuery()->find($accessTokenId);

        if ($accessToken === null) {
            return false;
        }

        $this->database->transaction(function () use ($accessToken): void {
            $accessToken->refreshToken()->update(['revoked' => true]);
            $accessToken->revoke();
        });

        return true;
    }
}
