<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ReadIpcPaymentPosition;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadIpcPaymentPositionController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $ipcVersionId, ReadIpcPaymentPosition $read): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error(403);
        }
        $result = $read->execute($user, $contractId, $ipcVersionId);

        return match ($result['status']) {
            'ready' => response()->json(['data' => $result['data']]),
            'source-conflict' => response()->json(['error' => ['code' => 'PAYMENT_SOURCE_CONFLICT', 'message' => 'Verified installments exceed the exact approved payable amount.', 'retryable' => false]], 409),
            default => $this->error(404),
        };
    }

    private function error(int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $status === 403 ? 'FORBIDDEN' : 'NOT_FOUND', 'message' => 'The requested Contract IPC payment position is unavailable.', 'retryable' => false]], $status);
    }
}
