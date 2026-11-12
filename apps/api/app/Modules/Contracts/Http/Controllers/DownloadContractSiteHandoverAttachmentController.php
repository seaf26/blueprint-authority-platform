<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\DTOs\ContractHandoverAttachmentDelivery;
use App\Modules\Contracts\Services\DownloadContractSiteHandoverAttachment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadContractSiteHandoverAttachmentController extends Controller
{
    public function __invoke(
        Request $request,
        string $contractId,
        string $handoverId,
        int $businessVersion,
        string $fileVersionId,
        DownloadContractSiteHandoverAttachment $download,
    ): JsonResponse|StreamedResponse {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401, false);
        }
        $result = $download->execute($user, $contractId, $handoverId, $businessVersion, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('SOURCE_UNAVAILABLE', 503, true);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('HANDOVER_ATTACHMENT_NOT_FOUND', 404, false);
        }
        /** @var ContractHandoverAttachmentDelivery $delivery */
        $delivery = $result['delivery'];
        $headRequest = $request->isMethod('HEAD');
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
        $safe = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'handover-evidence');

        return $safe === '' ? 'handover-evidence' : mb_substr($safe, 0, 180);
    }

    private function error(string $code, int $status, bool $retryable): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'retryable' => $retryable],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toISOString()],
        ], $status);
    }
}
