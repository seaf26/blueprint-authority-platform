<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\Payments\Services\DownloadIpcQuantityDisputeEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadIpcQuantityDisputeEvidenceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $audience, string $disputeId, string $source, string $fileVersionId, DownloadIpcQuantityDisputeEvidence $download): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $download->execute($user, $contractId, $audience, $disputeId, $source, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('EVIDENCE_UNAVAILABLE', 503);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('IPC_DISPUTE_EVIDENCE_NOT_FOUND', 404);
        }

        $delivery = $result['delivery'];
        $expectedBytes = PrivateEvidenceStreamCompletion::expectedBytes($delivery->stream);
        if ($expectedBytes === null) {
            if (is_resource($delivery->stream)) {
                fclose($delivery->stream);
            }

            return $this->error('EVIDENCE_UNAVAILABLE', 503);
        }
        $basename = basename(str_replace('\\', '/', $delivery->filename));
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'payment-evidence');
        $filename = $filename === '' ? 'payment-evidence' : mb_substr($filename, 0, 180);

        $headRequest = $request->isMethod('HEAD');
        if ($headRequest && is_resource($delivery->stream)) {
            fclose($delivery->stream);
        }

        return response()->streamDownload(function () use ($delivery, $download, $disputeId, $audience, $source, $headRequest): void {
            if ($headRequest) {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }

                return;
            }
            try {
                $bytesSent = fpassthru($delivery->stream);
                if (PrivateEvidenceStreamCompletion::isComplete($delivery->stream, $bytesSent, connection_aborted() !== 0)) {
                    $download->recordCompleted($delivery, $bytesSent, $disputeId, $audience, $source);
                }
            } finally {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }
            }
        }, $filename, [
            'Content-Type' => 'application/octet-stream', 'Content-Length' => (string) $expectedBytes,
            'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache',
        ]);
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => 'The requested payment evidence is unavailable.', 'retryable' => $status === 503], 'meta' => ['correlation_id' => (string) Str::uuid()]], $status);
    }
}
