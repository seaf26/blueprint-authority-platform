<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ListSiteNotifications;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListSiteNotificationsController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListSiteNotifications $notifications): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $notifications->list($user, $contractId) : ['status' => 'inaccessible'];
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'SITE_NOTIFICATIONS_NOT_FOUND']], 404);
        }

        return response()->json(['data' => ['items' => $result['items'], 'unreadCount' => $result['unreadCount']]]);
    }
}
