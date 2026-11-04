<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\DownloadTenderTechnicalBidDocument;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadTenderTechnicalBidDocumentController extends Controller
{
    public function __invoke(Request $request, string $tenderId, string $bidId, DownloadTenderTechnicalBidDocument $download): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        $result = $download->execute($user, $tenderId, $bidId);
        if ($result['status'] === 'unavailable') {
            return response()->json(['error' => ['code' => 'EVIDENCE_UNAVAILABLE']], 503);
        }
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'TECHNICAL_BID_NOT_FOUND']], 404);
        }
        $delivery = $result['delivery'];
        $basename = basename(str_replace('\\', '/', $delivery['filename']));
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'technical-bid');

        return response()->streamDownload(function () use ($delivery, $download): void {
            try {
                $streamStat = fstat($delivery['stream']);
                $expectedBytes = is_array($streamStat)
                    ? $streamStat[7]
                    : null;
                $sent = fpassthru($delivery['stream']);
                if ($expectedBytes !== null && $sent === $expectedBytes && ! connection_aborted()) {
                    $download->completed($delivery, $sent);
                }
            } finally {
                if (is_resource($delivery['stream'])) {
                    fclose($delivery['stream']);
                }
            }
        }, $filename === '' ? 'technical-bid' : mb_substr($filename, 0, 180), ['Content-Type' => 'application/octet-stream', 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }
}
