<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\Site\Services\DownloadSiteContractorDrawingDisputeEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadSiteContractorDrawingDisputeEvidenceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $disputeId, string $fileVersionId, DownloadSiteContractorDrawingDisputeEvidence $download): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }

        $result = $download->execute($user, $contractId, $disputeId, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('EVIDENCE_UNAVAILABLE', 503);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('DRAWING_DISPUTE_EVIDENCE_NOT_FOUND', 404);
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
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'drawing-dispute-evidence');
        $filename = $filename === '' ? 'drawing-dispute-evidence' : mb_substr($filename, 0, 180);

        $headRequest = $request->isMethod('HEAD');
        if ($headRequest && is_resource($delivery->stream)) {
            fclose($delivery->stream);
        }

        return response()->streamDownload(function () use ($delivery, $download, $headRequest): void {
            if ($headRequest) {
                return;
            }

            try {
                $bytesSent = fpassthru($delivery->stream);
                if (PrivateEvidenceStreamCompletion::isComplete($delivery->stream, $bytesSent, connection_aborted() !== 0)) {
                    $download->recordCompleted($delivery, $bytesSent);
                }
            } finally {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }
            }
        }, $filename, [
            'Content-Type' => 'application/octet-stream',
            'Content-Length' => (string) $expectedBytes,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
            'Pragma' => 'no-cache',
        ]);
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => 'The requested drawing-dispute evidence is unavailable.', 'retryable' => $status === 503], 'meta' => ['correlation_id' => (string) Str::uuid()]], $status);
    }
}
