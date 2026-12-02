<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ReadIpcPaymentDueDate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadIpcPaymentDueDateController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $ipcVersionId, ReadIpcPaymentDueDate $read): JsonResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        $result = $read->execute($user, $contractId, $ipcVersionId);

        if ($result['status'] === 'ready') {
            return response()->json([
                'data' => $result['data'] ?? [],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
            ])->header('Cache-Control', 'private, no-store');
        }

        return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'The requested Contract IPC payment position is unavailable.', 'retryable' => false]], 404)
            ->header('Cache-Control', 'private, no-store');
    }
}
