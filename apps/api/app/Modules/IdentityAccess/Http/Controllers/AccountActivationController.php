<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\AcceptCompanyInvitation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Laravel\Passport\Passport;

/**
 * Unauthenticated, throttled endpoints: accept an invitation, request a password reset, reset a password.
 * Responses never reveal whether an email address or token exists beyond what the caller already holds.
 */
final class AccountActivationController extends Controller
{
    public function accept(Request $request, AcceptCompanyInvitation $accept): JsonResponse
    {
        $validator = Validator::make($this->body($request, ['token', 'password']), [
            'token' => ['required', 'string', 'min:32', 'max:128'],
            'password' => ['required', 'string', 'max:256', PasswordRule::min(12)->letters()->numbers()],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The request is invalid.', 422, $validator->errors()->toArray());
        }
        $body = $validator->validated();
        $result = $accept->execute($body['token'], $body['password']);

        return match ($result['status']) {
            'accepted' => $this->ok(['status' => 'accepted'], 201),
            'expired' => $this->error('INVITATION_EXPIRED', 'This invitation has expired. Ask your administrator to send a new one.', 410),
            'email-already-registered' => $this->error('EMAIL_IN_USE', 'This email address is already registered.', 409),
            default => $this->error('INVITATION_INVALID', 'This invitation link is not valid.', 404),
        };
    }

    public function forgot(Request $request): JsonResponse
    {
        $validator = Validator::make($this->body($request, ['email']), ['email' => ['required', 'string', 'max:255', 'email']]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The request is invalid.', 422);
        }
        // The broker silently does nothing for unknown addresses; the response is identical either way.
        Password::sendResetLink(['email' => mb_strtolower(trim($validator->validated()['email']))]);

        return $this->ok(['status' => 'accepted'], 202);
    }

    public function reset(Request $request): JsonResponse
    {
        $validator = Validator::make($this->body($request, ['email', 'token', 'password']), [
            'email' => ['required', 'string', 'max:255', 'email'],
            'token' => ['required', 'string', 'max:256'],
            'password' => ['required', 'string', 'max:256', PasswordRule::min(12)->letters()->numbers()],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The request is invalid.', 422, $validator->errors()->toArray());
        }
        $body = $validator->validated();
        $status = Password::reset(
            ['email' => mb_strtolower(trim($body['email'])), 'token' => $body['token'], 'password' => $body['password']],
            static function (User $user, string $password): void {
                DB::transaction(static function () use ($user, $password): void {
                    $user->forceFill(['password' => $password, 'must_change_password' => false])->save();
                    Passport::token()->newQuery()->where('user_id', $user->getKey())->where('revoked', false)->get()
                        ->each(static function ($accessToken): void {
                            $accessToken->refreshToken()->update(['revoked' => true]);
                            $accessToken->revoke();
                        });
                });
            },
        );

        return $status === Password::PASSWORD_RESET
            ? $this->ok(['status' => 'reset'])
            : $this->error('RESET_INVALID', 'This password reset link is not valid or has expired.', 422);
    }

    /**
     * @param  list<string>  $allowed
     * @return array<string,mixed>
     */
    private function body(Request $request, array $allowed): array
    {
        $body = $request->json()->all();

        return array_intersect_key($body, array_flip($allowed));
    }

    /** @param array<string,mixed> $data */
    private function ok(array $data, int $status = 200): JsonResponse
    {
        return response()->json(['data' => $data], $status)->header('Cache-Control', 'no-store');
    }

    /** @param array<string,mixed>|null $details */
    private function error(string $code, string $message, int $status, ?array $details = null): JsonResponse
    {
        return response()->json(['error' => array_filter(['code' => $code, 'message' => $message, 'retryable' => false, 'details' => $details])], $status)
            ->header('Cache-Control', 'no-store');
    }
}
