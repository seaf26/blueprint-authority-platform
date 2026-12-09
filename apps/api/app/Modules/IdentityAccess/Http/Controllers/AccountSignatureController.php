<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\AccountSignatures;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The caller's own signature image for printed site forms (owner request 2026-12-09): read, save, remove. */
final class AccountSignatureController extends Controller
{
    private const DATA_URL = '/^data:image\/png;base64,([A-Za-z0-9+\/]+={0,2})$/';

    public function show(Request $request, AccountSignatures $signatures): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User ? $signatures->readOwn($user) : ['status' => 'not-found']);
    }

    public function update(Request $request, AccountSignatures $signatures): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        if (! $user instanceof User || $keys !== ['image', 'record_version'] || ! is_string($input['image'])
            || ! is_int($input['record_version']) || $input['record_version'] < 0
            || preg_match(self::DATA_URL, $input['image'], $match) !== 1) {
            return $this->error('VALIDATION_FAILED', 'Send image (a PNG data URL) and record_version.', 422);
        }
        $bytes = base64_decode($match[1], true);
        $result = $bytes === false ? ['status' => 'invalid'] : $signatures->save($user, $bytes, $input['record_version']);

        return $this->respond($result);
    }

    public function remove(Request $request, AccountSignatures $signatures): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        if (! $user instanceof User || array_keys($input) !== ['record_version'] || ! is_int($input['record_version']) || $input['record_version'] < 0) {
            return $this->error('VALIDATION_FAILED', 'Send record_version.', 422);
        }

        return $this->respond($signatures->remove($user, $input['record_version']));
    }

    /** @param  array{status:string,signature?:array<string,mixed>}  $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'available', 'saved' => response()->json(['data' => $result['signature'] ?? []])->header('Cache-Control', 'private, no-store'),
            'conflict' => $this->error('VERSION_CONFLICT', 'Your signature changed. Reload and try again.', 409),
            'invalid' => $this->error('VALIDATION_FAILED', 'The signature must be a PNG with a transparent background, 256 KB or less.', 422),
            default => $this->error('NOT_FOUND', 'No account was found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
