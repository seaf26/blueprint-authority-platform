<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\CompanyProfiles;
use App\Modules\IdentityAccess\Services\CompanySetup;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Spec 362: company details after the first sign-in of a company created by a tender invitation email. */
final class CompanySetupController extends Controller
{
    public function show(Request $request, CompanySetup $setup): JsonResponse
    {
        $user = $request->user();
        $required = $user instanceof User && $setup->required($user);

        return response()->json(['data' => ['required' => $required]])->header('Cache-Control', 'private, no-store');
    }

    public function finish(Request $request, CompanySetup $setup): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        $expected = [...CompanySetup::FIELDS, 'record_version'];
        sort($expected);
        $version = $input['record_version'] ?? null;
        if ($keys !== $expected || ! is_int($version) || $version < 0) {
            return $this->error('VALIDATION_FAILED', 'Send record_version, name_en, name_ar, phone and address.', 422);
        }
        foreach (CompanySetup::FIELDS as $key) {
            $value = $input[$key];
            if ($value !== null && (! is_string($value) || mb_strlen($value) > CompanyProfiles::TEXT_LIMITS[$key]
                || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', $value) === 1)) {
                return $this->error('VALIDATION_FAILED', 'A value is too long or not text.', 422);
            }
        }

        $result = $setup->finish($user, array_intersect_key($input, array_flip(CompanySetup::FIELDS)), $version);

        return match ($result['status']) {
            'updated' => response()->json(['data' => $result['profile']])->header('Cache-Control', 'private, no-store'),
            'name-required' => $this->error('NAME_REQUIRED', 'Enter the company name in English or Arabic.', 422),
            'conflict' => $this->error('VERSION_CONFLICT', 'The company profile changed. Reload and try again.', 409),
            'done' => $this->error('ALREADY_DONE', 'The company details were already filled in.', 409),
            default => $this->error('FORBIDDEN', 'A current company administrator account is required.', 403),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
