<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteContractorDrawingReviewQueue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListSiteContractorDrawingReviewQueueController extends Controller
{
    public function __invoke(Request $request, string $contractId, SiteContractorDrawingReviewQueue $queue): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $queue->list($user, $contractId) : ['status' => 'inaccessible', 'items' => [], 'submittedDisputes' => []];

        return $result['status'] === 'ready' ? response()->json(['data' => ['items' => $result['items'], 'submittedDisputes' => $result['submittedDisputes']]]) : response()->json(['error' => ['code' => 'DRAWING_REVIEW_QUEUE_NOT_FOUND']], 404);
    }
}
