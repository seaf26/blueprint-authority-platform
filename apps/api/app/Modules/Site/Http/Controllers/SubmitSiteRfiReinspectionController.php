<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Site\Services\SubmitSiteInspection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Submits the one follow-up that a specific issued RFI answer requires. */
final class SubmitSiteRfiReinspectionController extends Controller
{
    public function __invoke(
        Request $request,
        string $contractId,
        string $answerId,
        SubmitSiteInspection $service,
        SubmitSiteInspectionController $inspection,
    ): JsonResponse {
        return $inspection->submit($request, $service, $contractId, $answerId);
    }
}
