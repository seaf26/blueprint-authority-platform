<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ReadScopedSiteContractorDrawing;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadScopedSiteContractorDrawingController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $drawingId, ReadScopedSiteContractorDrawing $read): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $read->read($user, $contractId, $drawingId) : ['status' => 'inaccessible'];

        return $result['status'] === 'ready' ? response()->json(['data' => $result['data']]) : response()->json(['error' => ['code' => 'DRAWING_NOT_FOUND']], 404);
    }
}
