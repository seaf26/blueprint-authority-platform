<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\Tender\Services\DownloadTenderBidTeamCv;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadTenderBidTeamCvController extends Controller
{
    public function __invoke(Request $request, string $tenderId, string $bidId, string $memberId, DownloadTenderBidTeamCv $download): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        $result = $download->execute($user, $tenderId, $bidId, $memberId);
        if ($result['status'] === 'unavailable') {
            return response()->json(['error' => ['code' => 'EVIDENCE_UNAVAILABLE']], 503);
        }
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'TEAM_CV_NOT_FOUND']], 404);
        }
        $delivery = $result['delivery'];
        $expectedBytes = PrivateEvidenceStreamCompletion::expectedBytes($delivery['stream']);
        if ($expectedBytes === null) {
            if (is_resource($delivery['stream'])) {
                fclose($delivery['stream']);
            }

            return response()->json(['error' => ['code' => 'EVIDENCE_UNAVAILABLE']], 503);
        }
        $basename = basename(str_replace('\\', '/', $delivery['filename']));
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'team-cv');

        $headRequest = $request->isMethod('HEAD');
        if ($headRequest && is_resource($delivery['stream'])) {
            fclose($delivery['stream']);
        }

        return response()->streamDownload(function () use ($delivery, $download, $expectedBytes, $headRequest): void {
            if ($headRequest) {
                if (is_resource($delivery['stream'])) {
                    fclose($delivery['stream']);
                }

                return;
            }
            try {
                $sent = fpassthru($delivery['stream']);
                if ($sent === $expectedBytes && ! connection_aborted()) {
                    $download->completed($delivery, $sent);
                }
            } finally {
                if (is_resource($delivery['stream'])) {
                    fclose($delivery['stream']);
                }
            }
        }, $filename === '' ? 'team-cv' : mb_substr($filename, 0, 180), ['Content-Type' => 'application/octet-stream', 'Content-Length' => (string) $expectedBytes, 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }
}
