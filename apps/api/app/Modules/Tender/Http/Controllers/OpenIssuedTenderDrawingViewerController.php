<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\OpenIssuedTenderDrawingViewer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class OpenIssuedTenderDrawingViewerController extends Controller
{
    public function __invoke(Request $request, string $tenderId, string $fileVersionId, OpenIssuedTenderDrawingViewer $viewer): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User
            ? $viewer->execute($user, $tenderId, $fileVersionId, $request->query('retry') === '1')
            : ['status' => 'not-found'];
        $headers = ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache'];

        return match ($result['status']) {
            'not-found' => response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'Not found.', 'retryable' => false]], 404, $headers),
            'unavailable' => response()->json(['error' => ['code' => 'VIEWER_UNAVAILABLE', 'message' => 'The drawing viewer is temporarily unavailable.', 'retryable' => true]], 503, $headers),
            default => response()->json(['data' => $result], 200, $headers),
        };
    }
}
