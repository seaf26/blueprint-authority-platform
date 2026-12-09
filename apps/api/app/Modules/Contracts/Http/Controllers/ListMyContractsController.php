<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ListMyContracts;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListMyContractsController extends Controller
{
    public function __invoke(Request $request, ListMyContracts $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['data' => []]);
        }

        try {
            $items = $list->execute($user);
        } catch (QueryException) {
            return response()->json([
                'error' => ['code' => 'SOURCE_UNAVAILABLE', 'message' => 'Required contract source is unavailable.', 'retryable' => true],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
            ], 503);
        }

        return response()->json([
            'data' => $items,
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ]);
    }
}
