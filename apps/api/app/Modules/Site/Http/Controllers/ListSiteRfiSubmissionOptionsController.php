<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteRfiSubmissionOptions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListSiteRfiSubmissionOptionsController extends Controller
{
    public function __invoke(Request $request, string $contractId, SiteRfiSubmissionOptions $options): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error();
        }
        $result = $options->list($user, $contractId);
        if ($result['status'] !== 'ready') {
            return $this->error();
        }

        return response()->json(['data' => ['items' => $result['items']]]);
    }

    private function error(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'RFI_OPTIONS_NOT_FOUND', 'message' => 'Current RFI sources are unavailable.', 'retryable' => false]], 404);
    }
}
