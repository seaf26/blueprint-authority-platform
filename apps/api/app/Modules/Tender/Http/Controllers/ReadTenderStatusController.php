<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ReadTenderStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadTenderStatusController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ReadTenderStatus $read): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $read->execute($user, $tenderId);

        return match ($result['status']) {
            'ready' => response()->json(['data' => $result['data'], 'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()]]),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 404),
            'unavailable' => $this->error('TENDER_STATUS_UNAVAILABLE', 503),
            default => $this->error('FORBIDDEN', 403),
        };
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => $status === 503], 'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()]], $status);
    }
}
