<?php

namespace App\Modules\Tender\BoqSheet;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The issued BOQ's name for a tender, for the contractor's "My tenders" cards. */
final class TenderBoqTitleController extends Controller
{
    public function __invoke(Request $request, string $tenderId, TenderBoqTitle $boqTitle): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User && $request->query() === [] ? $boqTitle->read($user, $tenderId) : ['status' => 'inaccessible'];
        if ($result['status'] !== 'ok') {
            return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'Not found.', 'retryable' => false]], 404);
        }

        $data = ['tenderId' => $tenderId, 'boqTitle' => $result['title'] ?? null];
        if (($result['companies'] ?? []) !== []) {
            $data['companies'] = $result['companies'];
        }

        return response()->json(['data' => $data])
            ->header('Cache-Control', 'private, no-store');
    }
}
