<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ReadIpcClaimOptions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadIpcClaimOptionsController extends Controller
{
    public function __invoke(Request $request, string $contractId, ReadIpcClaimOptions $read): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contractor payment authority is required.', 403);
        }
        $result = $read->execute($user, $contractId);

        return match ($result['status']) {
            'ready' => response()->json(['items' => $result['items']], 200)->header('Cache-Control', 'private, no-store'),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Contractor Site Engineer grant is required.', 403),
            'source-changed' => $this->error('VERSION_CONFLICT', 'The active Contract, handover, or Site source changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Contract payment sources are unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
