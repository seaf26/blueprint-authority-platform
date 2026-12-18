<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use Illuminate\Contracts\Hashing\Hasher;
use Illuminate\Database\DatabaseManager;
use Illuminate\Validation\ValidationException;
use Laravel\Passport\Passport;

final readonly class ChangeCurrentUserPassword
{
    public function __construct(
        private DatabaseManager $database,
        private Hasher $hasher,
    ) {}

    public function execute(User $actor, string $currentPassword, string $newPassword): void
    {
        $this->database->transaction(function () use ($actor, $currentPassword, $newPassword): void {
            $user = User::query()->lockForUpdate()->findOrFail($actor->getKey());

            if (! $this->hasher->check($currentPassword, $user->getAuthPassword())) {
                throw ValidationException::withMessages([
                    'current_password' => [__('auth.password')],
                ]);
            }

            $user->password = $newPassword;
            // Spec 360 part 2: a password emailed with a tender invitation stops being required to change.
            $user->forceFill(['must_change_password' => false]);
            $user->save();

            Passport::token()->newQuery()
                ->where('user_id', $user->getKey())
                ->where('revoked', false)
                ->lockForUpdate()
                ->get()
                ->each(function ($accessToken): void {
                    $accessToken->refreshToken()->update(['revoked' => true]);
                    $accessToken->revoke();
                });
        });
    }
}
