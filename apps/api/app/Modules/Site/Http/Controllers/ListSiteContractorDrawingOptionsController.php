<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteContractorDrawingOptions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListSiteContractorDrawingOptionsController extends Controller
{
    public function __invoke(Request $request, string $contractId, SiteContractorDrawingOptions $options): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }
        $result = $options->list($user, $contractId);

        return $result['status'] === 'ready'
            ? response()->json(['data' => ['items' => $result['items'], 'resubmissionOptions' => $result['resubmissionOptions']]])
            : $this->notFound();
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'DRAWING_OPTIONS_NOT_FOUND', 'message' => 'Drawing sources are unavailable for the current account.', 'retryable' => false]], 404);
    }
}
