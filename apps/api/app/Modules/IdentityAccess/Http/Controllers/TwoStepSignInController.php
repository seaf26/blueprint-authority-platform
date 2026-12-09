<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\IdentityAccess\Services\TwoStepSignIn;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/** Spec 349: the two public steps before the password grant. Failures never say which part was wrong. */
final class TwoStepSignInController extends Controller
{
    /** Checks the password; sends a code when this person needs the second step. */
    public function start(Request $request, TwoStepSignIn $steps): JsonResponse
    {
        $validator = Validator::make($request->only(['email', 'password']), [
            'email' => ['required', 'string', 'max:255'],
            'password' => ['required', 'string', 'max:256'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $input = $validator->validated();
        $result = $steps->start($input['email'], $input['password']);

        return match ($result['status']) {
            'invalid' => $this->error('INVALID_CREDENTIALS', 401),
            'rate-limited' => $this->error('TWO_STEP_RATE_LIMITED', 429, ['Retry-After' => (string) $result['retryAfter']], true),
            'not-required' => $this->data(['twoStep' => false]),
            default => $this->data([
                'twoStep' => true,
                'challengeId' => $result['challengeId'],
                'expiresInSeconds' => TwoStepSignIn::CODE_MINUTES * 60,
                'resendAfterSeconds' => TwoStepSignIn::RESEND_SECONDS,
            ]),
        };
    }

    /** Checks the emailed code; the sign-in must follow within two minutes. */
    public function verify(Request $request, TwoStepSignIn $steps): JsonResponse
    {
        $validator = Validator::make($request->only(['challengeId', 'code']), [
            'challengeId' => ['required', 'uuid'],
            'code' => ['required', 'string', 'regex:/^\d{6}$/'],
        ]);
        if ($validator->fails() || ! $steps->verify($validator->validated()['challengeId'], $validator->validated()['code'])) {
            return $this->error('TWO_STEP_CODE_INVALID', 422);
        }

        return $this->data(['verified' => true, 'signInWithinSeconds' => TwoStepSignIn::VERIFIED_SECONDS]);
    }

    private function data(mixed $data): JsonResponse
    {
        return response()->json(['data' => $data], 200, ['Cache-Control' => 'private, no-store, max-age=0']);
    }

    /** @param array<string, string> $headers */
    private function error(string $code, int $status, array $headers = [], bool $retryable = false): JsonResponse
    {
        return response()->json(
            ['error' => ['code' => $code, 'message' => 'The sign-in step could not be completed.', 'retryable' => $retryable], 'meta' => ['correlation_id' => (string) Str::uuid()]],
            $status,
            ['Cache-Control' => 'private, no-store, max-age=0'] + $headers,
        );
    }
}
