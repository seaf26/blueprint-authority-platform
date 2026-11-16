<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\Tender\Services\DownloadOwnTenderBidDraftEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadOwnTenderBidDraftEvidenceController extends Controller
{
    public function __invoke(Request $request, string $tenderId, string $fileVersionId, DownloadOwnTenderBidDraftEvidence $download): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401, false);
        }
        $result = $download->execute($user, $tenderId, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->sourceUnavailable();
        }
        if ($result['status'] !== 'ready') {
            return $this->error('TENDER_NOT_FOUND', 'Tender or requested evidence is unavailable.', 404, false);
        }
        $delivery = $result['delivery'];
        $expectedBytes = PrivateEvidenceStreamCompletion::expectedBytes($delivery['stream']);
        if ($expectedBytes === null) {
            if (is_resource($delivery['stream'])) {
                fclose($delivery['stream']);
            }

            return $this->sourceUnavailable();
        }
        $basename = basename(str_replace('\\', '/', $delivery['filename']));
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'bid-evidence');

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
        }, $filename === '' ? 'bid-evidence' : mb_substr($filename, 0, 180), [
            'Content-Type' => 'application/octet-stream',
            'Content-Length' => (string) $expectedBytes,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
            'Pragma' => 'no-cache',
        ]);
    }

    private function sourceUnavailable(): JsonResponse
    {
        return $this->error('SOURCE_UNAVAILABLE', 'Tender evidence is temporarily unavailable.', 503, true);
    }

    private function error(string $code, string $message, int $status, bool $retryable): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $retryable],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
