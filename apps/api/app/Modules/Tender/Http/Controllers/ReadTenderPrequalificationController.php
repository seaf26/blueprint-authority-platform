<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ReadTenderPrequalification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadTenderPrequalificationController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ReadTenderPrequalification $read): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $read->execute($user, $tenderId);

        return match ($outcome['status']) {
            'ready' => response()->json([
                'data' => $outcome['data'],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
            ]),
            'denied' => $this->error('FORBIDDEN', 'Current Contractor Tender authority is required.', 403),
            'inaccessible' => $this->error('TENDER_REGISTRATION_NOT_FOUND', 'Tender registration not found.', 404),
            default => $this->error('TENDER_REQUIREMENTS_UNAVAILABLE', 'Tender prequalification requirements are unavailable.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
