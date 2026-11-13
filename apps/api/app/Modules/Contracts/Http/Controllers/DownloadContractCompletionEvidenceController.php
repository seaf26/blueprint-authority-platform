<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\DTOs\ContractCompletionEvidenceDelivery;
use App\Modules\Contracts\Services\DownloadContractCompletionEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadContractCompletionEvidenceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $fileVersionId, DownloadContractCompletionEvidence $download): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401, false);
        }
        $headRequest = $request->isMethod('HEAD');
        $result = $download->execute($user, $contractId, $fileVersionId, ! $headRequest);
        if ($result['status'] === 'unavailable') {
            return $this->error('SOURCE_UNAVAILABLE', 503, true);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('COMPLETION_EVIDENCE_NOT_FOUND', 404, false);
        }
        /** @var ContractCompletionEvidenceDelivery $delivery */
        $delivery = $result['delivery'];
        if ($headRequest && is_resource($delivery->stream)) {
            fclose($delivery->stream);
        }

        return response()->streamDownload(function () use ($delivery, $download, $headRequest): void {
            if ($headRequest) {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }

                return;
            }
            try {
                $bytesSent = fpassthru($delivery->stream);
                $download->recordCompleted($delivery, $bytesSent, connection_aborted() !== 0);
            } finally {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }
            }
        }, $this->safeFilename($delivery->filename), [
            'Content-Type' => 'application/octet-stream',
            'Content-Length' => (string) $delivery->expectedBytes,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
            'Pragma' => 'no-cache',
        ]);
    }

    private function safeFilename(string $filename): string
    {
        $basename = basename(str_replace('\\', '/', $filename));
        $safe = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'completion-evidence');

        return $safe === '' ? 'completion-evidence' : mb_substr($safe, 0, 180);
    }

    private function error(string $code, int $status, bool $retryable): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'retryable' => $retryable],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toISOString()],
        ], $status);
    }
}
