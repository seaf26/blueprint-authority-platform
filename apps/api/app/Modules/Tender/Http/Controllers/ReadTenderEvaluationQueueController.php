<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ReadTenderEvaluationQueue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadTenderEvaluationQueueController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ReadTenderEvaluationQueue $read): JsonResponse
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
            'denied' => $this->error('FORBIDDEN', 'Current Owner Tender evaluator authority is required.', 403),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 'Tender not found.', 404),
            default => $this->error('TENDER_EVALUATION_SOURCE_UNAVAILABLE', 'Tender submission evidence is unavailable.', 503),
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
