<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\UploadContractProgrammeSource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class UploadContractProgrammeSourceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $programmeId, int $version, UploadContractProgrammeSource $upload): JsonResponse
    {
        $commandId = $request->header('Idempotency-Key');
        $user = $request->user();
        $file = $request->file('file');
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        if (! is_string($commandId) || strlen($commandId) < 3 || strlen($commandId) > 128 || $file === null || ! $file->isValid()) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $result = $upload->execute($user, $contractId, $programmeId, $version, $commandId, $file);
        $status = match ($result['status']) {
            'created' => 201, 'replayed' => 200, 'retry-conflict' => 409, default => 403
        };

        return response()->json(isset($result['data']) ? ['data' => $result['data']] : ['error' => ['code' => strtoupper(str_replace('-', '_', $result['status']))]], $status);
    }
}
