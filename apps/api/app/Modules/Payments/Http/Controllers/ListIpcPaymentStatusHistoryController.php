<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ListIpcPaymentStatusHistory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListIpcPaymentStatusHistoryController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListIpcPaymentStatusHistory $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }

        $result = $list->execute($user, $contractId);
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        return response()->json(['data' => ['items' => $result['items']]])
            ->header('Cache-Control', 'private, no-store');
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'CONTRACT_NOT_FOUND', 'message' => 'Contract not found.', 'retryable' => false]], 404);
    }
}
