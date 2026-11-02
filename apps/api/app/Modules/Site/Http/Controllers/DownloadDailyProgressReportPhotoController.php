<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\DownloadDailyProgressReportPhoto;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadDailyProgressReportPhotoController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $reportId, string $fileVersionId, DownloadDailyProgressReportPhoto $download): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $download->execute($user, $contractId, $reportId, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('REPORT_PHOTO_UNAVAILABLE', 503);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('REPORT_PHOTO_NOT_FOUND', 404);
        }

        $delivery = $result['delivery'];
        $basename = basename(str_replace('\\', '/', $delivery->filename));
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'site-report-photo');
        $filename = $filename === '' ? 'site-report-photo' : mb_substr($filename, 0, 180);

        return response()->streamDownload(function () use ($delivery, $download): void {
            try {
                $bytesSent = fpassthru($delivery->stream);
                if (! connection_aborted()) {
                    $download->recordCompleted($delivery, $bytesSent);
                }
            } finally {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }
            }
        }, $filename, ['Content-Type' => 'application/octet-stream', 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => 'The requested Site report photo is unavailable.', 'retryable' => $status === 503], 'meta' => ['correlation_id' => (string) Str::uuid()]], $status);
    }
}
