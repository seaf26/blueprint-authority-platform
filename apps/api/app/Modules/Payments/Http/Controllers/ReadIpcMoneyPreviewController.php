<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\IpcMoneyPreview;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadIpcMoneyPreviewController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $claimId, IpcMoneyPreview $preview): JsonResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        $result = $preview->execute($user, $contractId, $claimId);

        if ($result['status'] === 'ok') {
            return response()->json([
                'data' => $result['data'] ?? [],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
            ])->header('Cache-Control', 'private, no-store');
        }

        [$code, $message, $status] = match ($result['status']) {
            'not-found', 'source-changed' => ['NOT_FOUND', 'The claim is not awaiting Owner approval on this contract.', 404],
            default => ['FORBIDDEN', 'Current Owner approval authority for this contract is required.', 403],
        };

        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status)->header('Cache-Control', 'private, no-store');
    }
}
