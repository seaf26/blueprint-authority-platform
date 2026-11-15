<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\DownloadContractTerms;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadContractTermsController extends Controller
{
    public function __invoke(Request $request, string $contractId, DownloadContractTerms $terms): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401, false);
        }

        $result = $terms->execute($user, $contractId);
        if ($result['status'] === 'unavailable') {
            return $this->error('SOURCE_UNAVAILABLE', 'The Contract terms source is temporarily unavailable.', 503, true);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('CONTRACT_NOT_FOUND', 'The Contract terms source is unavailable.', 404, false);
        }

        $delivery = $result['delivery'];
        $filename = basename(str_replace('\\', '/', $delivery->filename));
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $filename) ?? 'contract-terms');
        $filename = $filename === '' ? 'contract-terms' : mb_substr($filename, 0, 180);

        $headRequest = $request->isMethod('HEAD');
        if ($headRequest && is_resource($delivery->stream)) {
            fclose($delivery->stream);
        }

        return response()->streamDownload(function () use ($delivery, $terms, $headRequest): void {
            if ($headRequest) {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }

                return;
            }
            try {
                $bytesSent = fpassthru($delivery->stream);
                $terms->recordCompleted($delivery, $bytesSent, connection_aborted() !== 0);
            } finally {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }
            }
        }, $filename, [
            'Content-Type' => 'application/octet-stream',
            'Content-Length' => (string) $delivery->expectedBytes,
            'Cache-Control' => 'private, no-store, max-age=0',
            'Pragma' => 'no-cache',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function error(string $code, string $message, int $status, bool $retryable): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $retryable],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
