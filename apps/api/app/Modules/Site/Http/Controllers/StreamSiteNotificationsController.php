<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Foundation\Http\Middleware\UtcApiTimestamps;
use App\Support\RequestLookupMemo;
use App\Modules\Site\Services\ListSiteNotifications;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Streams only the recipient's currently authorized Site inbox; clients reconnect after this bounded stream ends. */
final class StreamSiteNotificationsController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListSiteNotifications $notifications): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User || $notifications->list($user, $contractId)['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'SITE_NOTIFICATIONS_NOT_FOUND']], 404);
        }

        return response()->stream(function () use ($user, $contractId, $notifications): void {
            $last = null;
            for ($tick = 0; $tick < 25; $tick++) {
                // This request stays open; forget remembered lookups so access removed meanwhile is seen.
                app(RequestLookupMemo::class)->forgetAll();
                $result = $notifications->list($user, $contractId);
                if ($result['status'] !== 'ready') {
                    echo "event: access-revoked\ndata: {}\n\n";
                    @ob_flush();
                    flush();

                    return;
                }
                // A stream is not a JSON response, so the UTC marking middleware does not reach it; mark times here.
                $payload = UtcApiTimestamps::mark(['items' => $result['items'], 'unreadCount' => $result['unreadCount'], 'mutedCategories' => $result['mutedCategories']]);
                $fingerprint = hash('sha256', json_encode($payload, JSON_THROW_ON_ERROR));
                if ($fingerprint !== $last) {
                    echo 'event: inbox'."\n".'data: '.json_encode($payload, JSON_THROW_ON_ERROR)."\n\n";
                    $last = $fingerprint;
                } else {
                    echo ": keep-alive\n\n";
                }
                @ob_flush();
                flush();
                if (connection_aborted()) {
                    return;
                }
                sleep(1);
            }
        }, 200, ['Content-Type' => 'text/event-stream', 'Cache-Control' => 'private, no-store, no-transform', 'Connection' => 'keep-alive', 'X-Accel-Buffering' => 'no']);
    }
}
