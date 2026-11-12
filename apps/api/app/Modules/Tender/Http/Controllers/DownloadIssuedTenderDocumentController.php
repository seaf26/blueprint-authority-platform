<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ControlledEvidence\Services\PreparePrivateEvidenceDelivery;
use App\Modules\Tender\Services\DownloadIssuedTenderDocument;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadIssuedTenderDocumentController extends Controller
{
    public function __invoke(Request $request, string $tenderId, string $fileVersionId, DownloadIssuedTenderDocument $service, PreparePrivateEvidenceDelivery $deliveryService): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401, false);
        }
        $result = $service->execute($user, $tenderId, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('SOURCE_UNAVAILABLE', 'Tender source facts are temporarily unavailable.', 503, true);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('TENDER_NOT_FOUND', 'The tender document is unavailable.', 404, false);
        }

        $delivery = $result['delivery'];
        $filename = $this->safeFilename($delivery->filename);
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

    private function safeFilename(string $filename): string
    {
        $basename = basename(str_replace('\\', '/', $filename));
        $safe = preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'tender-document';
        $safe = trim($safe);

        return $safe === '' ? 'tender-document' : mb_substr($safe, 0, 180);
    }

    private function error(string $code, string $message, int $status, bool $retryable): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $retryable],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
