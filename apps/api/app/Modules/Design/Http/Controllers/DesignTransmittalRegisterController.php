<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignTransmittalRegister;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Stitch S05 / S06: read-only transmittal register and transmittal record. */
final class DesignTransmittalRegisterController extends Controller
{
    public function index(Request $request, string $projectId, DesignTransmittalRegister $register): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $register->list($user, $projectId);
        if ($result['status'] !== 'available') {
            return $this->error('NOT_FOUND', 'The project transmittal register is unavailable.', 404);
        }

        return $this->ok([
            'projectId' => $projectId,
            'viewerSide' => $result['viewerSide'],
            'canCompose' => $result['canCompose'],
            'items' => $result['items'],
            'truncated' => $result['truncated'],
        ]);
    }

    public function show(Request $request, string $projectId, string $transmittalId, DesignTransmittalRegister $register): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $register->show($user, $projectId, strtolower($transmittalId));
        if ($result['status'] !== 'available') {
            return $this->error('NOT_FOUND', 'The transmittal is unavailable.', 404);
        }

        return $this->ok([
            'projectId' => $projectId,
            'viewerSide' => $result['viewerSide'],
            'transmittal' => $result['transmittal'],
        ]);
    }

    /** @param array<string,mixed> $data */
    private function ok(array $data): JsonResponse
    {
        return response()->json([
            'data' => $data,
            'meta' => [
                'correlationId' => (string) Str::uuid(),
                'dataAsOf' => now()->toISOString(),
                'sourceVersion' => 1,
            ],
        ]);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
