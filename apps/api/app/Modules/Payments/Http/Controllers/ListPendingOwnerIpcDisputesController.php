<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ListPendingOwnerIpcDisputes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListPendingOwnerIpcDisputesController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListPendingOwnerIpcDisputes $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current appointed Resident Engineer authority is required.', 403);
        }
        $result = $list->execute($user, $contractId);

        return match ($result['status']) {
            'ok' => response()->json(['data' => $result['items']])->header('Cache-Control', 'private, no-store'),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Resident Engineer grant is required.', 403),
            default => $this->error('NOT_FOUND', 'The requested Contract dispute queue is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status)
            ->header('Cache-Control', 'private, no-store');
    }
}
