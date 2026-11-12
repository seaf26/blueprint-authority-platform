<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ListScopedFieldDocumentHistory;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListScopedFieldDocumentHistoryController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListScopedFieldDocumentHistory $documents): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }

        try {
            $result = $documents->execute($user, $contractId);
        } catch (QueryException) {
            return response()->json([
                'error' => ['code' => 'SOURCE_UNAVAILABLE', 'message' => 'Required field-document history source is unavailable.', 'retryable' => true],
                'meta' => $this->metadata(),
            ], 503);
        }

        if ($result === null) {
            return $this->notFound();
        }

        return response()->json($result + ['meta' => $this->metadata()]);
    }

    /** @return array{correlation_id:string,data_as_of:string} */
    private function metadata(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()];
    }

    private function notFound(): JsonResponse
    {
        return response()->json([
            'error' => ['code' => 'CONTRACT_NOT_FOUND', 'message' => 'Contract not found.', 'retryable' => false],
            'meta' => $this->metadata(),
        ], 404);
    }
}
