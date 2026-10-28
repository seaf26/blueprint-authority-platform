<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ReadIssuedTenderDocuments;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadIssuedTenderDocumentsController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ReadIssuedTenderDocuments $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED', 'message' => 'Authentication is required.', 'retryable' => false], 'meta' => $this->meta()], 401);
        }
        $result = $service->execute($user, $tenderId);

        return match ($result['status']) {
            'ready' => response()->json(['data' => $result['data'], 'meta' => $this->meta()]),
            'unavailable' => response()->json(['error' => ['code' => 'SOURCE_UNAVAILABLE', 'message' => 'Tender source facts are temporarily unavailable.', 'retryable' => true], 'meta' => $this->meta()], 503),
            default => response()->json(['error' => ['code' => 'TENDER_NOT_FOUND', 'message' => 'The tender is unavailable.', 'retryable' => false], 'meta' => $this->meta()], 404),
        };
    }

    /** @return array{correlation_id:string,data_as_of:string} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()];
    }
}
