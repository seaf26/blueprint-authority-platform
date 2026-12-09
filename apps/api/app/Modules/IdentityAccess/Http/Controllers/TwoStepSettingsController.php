<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\OnboardingAdministration;
use App\Modules\IdentityAccess\Services\TwoStepSignIn;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Spec 349 phase 3: a person's own two-step switch, and a billing administrator's company-wide requirement. */
final class TwoStepSettingsController extends Controller
{
    public function show(Request $request, TwoStepSignIn $steps, OnboardingAdministration $administration): JsonResponse
    {
        return $this->data($steps->status($this->user($request), $administration));
    }

    /** Emails the signed-in person a code, needed only to turn their own two-step off. */
    public function sendCode(Request $request, TwoStepSignIn $steps): JsonResponse
    {
        $result = $steps->issue($this->user($request));
        if ($result['status'] === 'rate-limited') {
            return $this->error('TWO_STEP_RATE_LIMITED', 429, ['Retry-After' => (string) $result['retryAfter']]);
        }

        return $this->data(['challengeId' => $result['challengeId'], 'expiresInSeconds' => TwoStepSignIn::CODE_MINUTES * 60, 'resendAfterSeconds' => TwoStepSignIn::RESEND_SECONDS]);
    }

    public function updatePersonal(Request $request, TwoStepSignIn $steps, OnboardingAdministration $administration): JsonResponse
    {
        $input = $request->json()->all();
        $enabled = $input['enabled'] ?? null;
        $challenge = $input['challengeId'] ?? null;
        $code = $input['code'] ?? null;
        if (! is_bool($enabled) || ($challenge !== null && ! (is_string($challenge) && Str::isUuid($challenge)))
            || ($code !== null && ! (is_string($code) && preg_match('/^\d{6}$/', $code) === 1))) {
            return $this->error('VALIDATION_FAILED', 422);
        }
        $user = $this->user($request);
        $result = $steps->setPersonal($user, $enabled, $challenge, $code);
        if ($result === 'code-needed') {
            return $this->error('TWO_STEP_CODE_NEEDED', 422);
        }
        if ($result === 'code-wrong') {
            return $this->error('TWO_STEP_CODE_INVALID', 422);
        }

        return $this->data($steps->status($user->refresh(), $administration));
    }

    public function updateCompany(Request $request, TwoStepSignIn $steps, OnboardingAdministration $administration): JsonResponse
    {
        $required = $request->json()->all()['required'] ?? null;
        if (! is_bool($required)) {
            return $this->error('VALIDATION_FAILED', 422);
        }
        $user = $this->user($request);
        if (! $steps->setCompanyRequired($user, $required, $administration)) {
            return $this->error('FORBIDDEN', 403);
        }

        return $this->data($steps->status($user->refresh(), $administration));
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        if (! $user instanceof User) {
            abort(401);
        }

        return $user;
    }

    private function data(mixed $data): JsonResponse
    {
        return response()->json(['data' => $data], 200, ['Cache-Control' => 'private, no-store, max-age=0']);
    }

    /** @param array<string, string> $headers */
    private function error(string $code, int $status, array $headers = []): JsonResponse
    {
        return response()->json(
            ['error' => ['code' => $code, 'message' => 'The two-step setting could not be changed.', 'retryable' => $status === 429], 'meta' => ['correlation_id' => (string) Str::uuid()]],
            $status,
            ['Cache-Control' => 'private, no-store, max-age=0'] + $headers,
        );
    }
}
