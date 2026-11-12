<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\DTOs\ContractProgrammeSourceDelivery;
use App\Modules\Contracts\Services\DownloadContractProgrammeSource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadContractProgrammeSourceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $programmeId, int $version, string $fileVersionId, DownloadContractProgrammeSource $download): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401, false);
        }
        $result = $download->execute($user, $contractId, $programmeId, $version, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('SOURCE_UNAVAILABLE', 503, true);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('PROGRAMME_SOURCE_NOT_FOUND', 404, false);
        }

        /** @var ContractProgrammeSourceDelivery $delivery */
        $delivery = $result['delivery'];
        $basename = basename(str_replace('\\', '/', $delivery->filename));
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'programme-source');
        $filename = $filename === '' ? 'programme-source' : mb_substr($filename, 0, 180);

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
        }, $filename, [
            'Content-Type' => 'application/octet-stream',
            'Content-Length' => (string) $delivery->expectedBytes,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
            'Pragma' => 'no-cache',
        ]);
    }

    private function error(string $code, int $status, bool $retryable): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => $retryable], 'meta' => ['correlation_id' => (string) Str::uuid()]], $status);
    }
}
