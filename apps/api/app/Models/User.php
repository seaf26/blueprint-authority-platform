<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use App\Modules\IdentityAccess\Services\TwoStepSignIn;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Passport\Contracts\OAuthenticatable;
use Laravel\Passport\HasApiTokens;

#[Fillable(['name', 'email', 'password'])]
#[Hidden(['password', 'remember_token'])]
class User extends Authenticatable implements OAuthenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /**
     * Passport's password grant: the password must be right, and a person who needs the emailed second step must
     * also hold a freshly verified code (spec 349), so skipping the web screen gains nothing.
     */
    public function findAndValidateForPassport(string $username, string $password, mixed $client = null): ?self
    {
        $steps = app(TwoStepSignIn::class);
        $user = $steps->findByPassword($username, $password);
        if ($user === null) {
            return null;
        }

        return ! $steps->requiredFor($user) || $steps->takeVerified($user) ? $user : null;
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
        ];
    }
}
