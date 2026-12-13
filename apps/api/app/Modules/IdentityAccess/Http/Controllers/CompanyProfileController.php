<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\CompanyProfiles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

/** Company letterhead for printed forms (owner request 2026-12-08: each company keeps its own logo). */
final class CompanyProfileController extends Controller
{
    public function show(Request $request, CompanyProfiles $profiles): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $profiles->readOwn($user);

        return $result['status'] === 'available' ? $this->ok($result['profile']) : $this->error('NOT_FOUND', 'No active company account.', 404);
    }

    public function update(Request $request, CompanyProfiles $profiles): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $input = $request->json()->all();
        $version = $input['record_version'] ?? null;
        $changes = $input['profile'] ?? null;
        $keys = array_keys($input);
        sort($keys);
        if ($keys !== ['profile', 'record_version'] || ! is_int($version) || $version < 0 || ! is_array($changes) || $changes === [] || array_is_list($changes)) {
            return $this->error('VALIDATION_FAILED', 'Send record_version and a profile object of known fields.', 422);
        }
        foreach ($changes as $key => $value) {
            $choices = CompanyProfiles::LAYOUT_CHOICES[$key] ?? null;
            if ($choices !== null) {
                if ($value !== null && ! in_array($value, $choices, true)) {
                    return $this->error('VALIDATION_FAILED', 'Unknown paper layout choice.', 422);
                }

                continue;
            }
            $limit = CompanyProfiles::TEXT_LIMITS[$key] ?? null;
            if ($limit === null || ($value !== null && (! is_string($value) || mb_strlen($value) > $limit || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', $value) === 1))) {
                return $this->error('VALIDATION_FAILED', 'Unknown field or value too long.', 422);
            }
            if ($key === 'email' && is_string($value) && trim($value) !== '' && filter_var(trim($value), FILTER_VALIDATE_EMAIL) === false) {
                return $this->error('VALIDATION_FAILED', 'The email address is not valid.', 422);
            }
        }

        return $this->respond($profiles->saveText($user, $changes, $version));
    }

    public function uploadLogo(Request $request, CompanyProfiles $profiles): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $file = $request->file('logo');
        $version = $request->input('record_version');
        if (! $file instanceof UploadedFile || ! $file->isValid() || $file->getSize() > CompanyProfiles::LOGO_MAX_BYTES
            || ! is_string($version) || preg_match('/^\d{1,9}$/', $version) !== 1) {
            return $this->error('VALIDATION_FAILED', 'Send one PNG, JPEG or WebP logo of 512 KB or less, with record_version.', 422);
        }
        $result = $profiles->saveLogo($user, (string) file_get_contents($file->getRealPath()), (int) $version);
        if ($result['status'] === 'invalid') {
            return $this->error('VALIDATION_FAILED', 'The logo must be a PNG, JPEG or WebP image of 512 KB or less.', 422);
        }

        return $this->respond($result);
    }

    public function removeLogo(Request $request, CompanyProfiles $profiles): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $input = $request->json()->all();
        if (array_keys($input) !== ['record_version'] || ! is_int($input['record_version']) || $input['record_version'] < 0) {
            return $this->error('VALIDATION_FAILED', 'Send record_version only.', 422);
        }

        return $this->respond($profiles->removeLogo($user, $input['record_version']));
    }

    public function contractLetterhead(Request $request, string $contractId, CompanyProfiles $profiles): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $profiles->contractLetterhead($user, $contractId);

        return $result['status'] === 'available' ? $this->ok($result['letterhead']) : $this->error('NOT_FOUND', 'The contract is not available.', 404);
    }

    /** @param array<string,mixed> $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'updated' => $this->ok($result['profile']),
            'conflict' => $this->error('VERSION_CONFLICT', 'The company profile changed. Reload and try again.', 409),
            default => $this->error('FORBIDDEN', 'A current company administrator account is required.', 403),
        };
    }

    /** @param array<string,mixed> $data */
    private function ok(array $data): JsonResponse
    {
        return response()->json([
            'data' => $data,
            'meta' => ['correlationId' => (string) Str::uuid(), 'dataAsOf' => now()->toISOString()],
        ])->header('Cache-Control', 'private, no-store');
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
