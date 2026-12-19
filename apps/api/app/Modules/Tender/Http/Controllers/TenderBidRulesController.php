<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ReadIssuedTenderDocuments;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * What the bid page must know about a tender's rules. A separate read because the issued-documents response is
 * fixed by the PL-01 contract. Same access as reading the issued documents.
 */
final class TenderBidRulesController extends Controller
{
    public function __invoke(Request $request, ReadIssuedTenderDocuments $documents, string $tenderId): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User || $documents->execute($user, $tenderId)['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'Tender not found.', 'retryable' => false]], 404);
        }

        return response()->json(['data' => [
            'alternatives_allowed' => (bool) DB::table('tender_packages')->where('id', $tenderId)->value('alternatives_allowed'),
        ]]);
    }
}
