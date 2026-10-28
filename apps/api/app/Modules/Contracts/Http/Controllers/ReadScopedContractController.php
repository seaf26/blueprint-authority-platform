<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ReadScopedContract;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadScopedContractController extends Controller
{
    public function __invoke(Request $request, string $contractId, ReadScopedContract $read): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }

        try {
            $contract = $read->execute($user, $contractId);
        } catch (QueryException) {
            return response()->json([
                'error' => ['code' => 'SOURCE_UNAVAILABLE', 'message' => 'Required contract source is unavailable.', 'retryable' => true],
                'meta' => $this->metadata(),
            ], 503);
        }

        if ($contract === null) {
            return $this->notFound();
        }

        return response()->json([
            'data' => $contract,
            'meta' => $this->metadata($contract['business_version']),
        ]);
    }

    /** @return array{correlation_id:string,data_as_of:string,source_version:int} */
    private function metadata(int $sourceVersion = 1): array
    {
        return [
            'correlation_id' => (string) Str::uuid(),
            'data_as_of' => now()->toIso8601String(),
            'source_version' => $sourceVersion,
        ];
    }

    private function notFound(): JsonResponse
    {
        return response()->json([
            'error' => ['code' => 'CONTRACT_NOT_FOUND', 'message' => 'Contract not found.', 'retryable' => false],
            'meta' => $this->metadata(),
        ], 404);
    }
}
