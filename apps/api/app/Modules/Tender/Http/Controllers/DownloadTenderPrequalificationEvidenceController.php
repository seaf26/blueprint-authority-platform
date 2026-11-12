<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ControlledEvidence\Services\PreparePrivateEvidenceDelivery;
use App\Modules\Tender\Services\DownloadTenderPrequalificationEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadTenderPrequalificationEvidenceController extends Controller
{
    public function __invoke(Request $request, string $tenderId, string $fileVersionId, DownloadTenderPrequalificationEvidence $service, PreparePrivateEvidenceDelivery $deliveryService): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $service->execute($user, $tenderId, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('SOURCE_UNAVAILABLE', 'Tender evidence is temporarily unavailable.', 503);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('TENDER_EVIDENCE_NOT_FOUND', 'Tender evidence is unavailable.', 404);
        }

        $delivery = $result['delivery'];
        $filename = basename(str_replace('\\', '/', $delivery->filename));
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $filename) ?? 'tender-evidence');
        $filename = $filename === '' ? 'tender-evidence' : mb_substr($filename, 0, 180);
        $headRequest = $request->isMethod('HEAD');
        if ($headRequest && is_resource($delivery->stream)) {
            fclose($delivery->stream);
        }
        $response = response()->streamDownload(function () use ($delivery, $deliveryService, $headRequest): void {
            if ($headRequest) {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }

                return;
            }
            try {
                $bytesSent = fpassthru($delivery->stream);
                $deliveryService->recordCompleted($delivery, $bytesSent, connection_aborted() !== 0);
            } finally {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }
            }
        }, $filename, [
            'Content-Type' => 'application/octet-stream',
            'Content-Length' => (string) $delivery->expectedBytes,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
            'Pragma' => 'no-cache',
        ]);

        return $response;
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 503],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
