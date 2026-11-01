<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ListSiteNotifications;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class UpdateSiteNotificationPreferencesController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListSiteNotifications $notifications): JsonResponse
    {
        $body = $request->json()->all();
        $categories = is_array($body) && array_keys($body) === ['mutedCategories'] && is_array($body['mutedCategories']) ? $body['mutedCategories'] : null;
        if ($categories === null || ! array_is_list($categories) || ! collect($categories)->every(fn ($value) => is_string($value))) {
            return response()->json(['error' => ['code' => 'VALIDATION_FAILED']], 422);
        }
        $user = $request->user();
        $result = $user instanceof User ? $notifications->updatePreferences($user, $contractId, $categories) : ['status' => 'inaccessible'];
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'SITE_NOTIFICATIONS_NOT_FOUND']], 404);
        }

        return response()->json(['data' => ['mutedCategories' => $result['mutedCategories']]]);
    }
}
