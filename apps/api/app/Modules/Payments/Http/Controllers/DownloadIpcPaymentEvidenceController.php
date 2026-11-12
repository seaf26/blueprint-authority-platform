<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\Payments\Services\DownloadIpcPaymentEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadIpcPaymentEvidenceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $ipcVersionId, string $evidenceKind, string $fileVersionId, DownloadIpcPaymentEvidence $download): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $download->execute($user, $contractId, $ipcVersionId, $evidenceKind, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('EVIDENCE_UNAVAILABLE', 503);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('IPC_PAYMENT_EVIDENCE_NOT_FOUND', 404);
        }
        $delivery = $result['delivery'];
        $expectedBytes = PrivateEvidenceStreamCompletion::expectedBytes($delivery->stream);
        if ($expectedBytes === null) {
            if (is_resource($delivery->stream)) {
                fclose($delivery->stream);
            }

            return $this->error('EVIDENCE_UNAVAILABLE', 503);
        }
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', basename(str_replace('\\', '/', $delivery->filename))) ?? 'payment-evidence');
        $filename = $filename === '' ? 'payment-evidence' : mb_substr($filename, 0, 180);
        $mediaType = in_array($delivery->mediaType, ['application/pdf', 'image/jpeg', 'image/png'], true) ? $delivery->mediaType : 'application/octet-stream';
        $headRequest = $request->isMethod('HEAD');
        if ($headRequest && is_resource($delivery->stream)) {
            fclose($delivery->stream);
        }

        return response()->stream(function () use ($delivery, $download, $headRequest): void {
            if ($headRequest) {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }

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
        }, 200, [
            'Content-Type' => $mediaType, 'Content-Length' => (string) $expectedBytes,
            'Content-Disposition' => 'inline; filename="'.addcslashes($filename, '"\\').'"',
            'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache',
        ]);
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => 'The requested payment evidence is unavailable.', 'retryable' => $status === 503], 'meta' => ['correlation_id' => (string) Str::uuid()]], $status);
    }
}
