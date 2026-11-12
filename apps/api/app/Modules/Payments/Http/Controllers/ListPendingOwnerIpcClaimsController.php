<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ListPendingOwnerIpcClaims;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListPendingOwnerIpcClaimsController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListPendingOwnerIpcClaims $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Owner payment authority is required.', 403);
        }

        $result = $list->execute($user, $contractId);

        return match ($result['status']) {
            'ok' => response()->json(['data' => $result['items']])->header('Cache-Control', 'private, no-store'),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Owner finance or CEO payment grant is required.', 403),
            'source-changed' => $this->error('VERSION_CONFLICT', 'The active Contract or current handover changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Contract Owner queue is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status)
            ->header('Cache-Control', 'private, no-store');
    }
}
