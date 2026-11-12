<?php

namespace App\Modules\Projects\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Projects\DTOs\ProjectDocumentContentDelivery;
use App\Modules\Projects\Services\CompleteProjectDocumentContentDelivery;
use App\Modules\Projects\Services\DownloadProjectDocumentVersion;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadProjectDocumentVersionController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $documentId, int $businessVersion, string $fileVersionId, DownloadProjectDocumentVersion $download, CompleteProjectDocumentContentDelivery $complete): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401, false);
        }

        $result = $download->execute($user, $projectId, $documentId, $businessVersion, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('SOURCE_UNAVAILABLE', 503, true);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('PROJECT_DOCUMENT_NOT_FOUND', 404, false);
        }

        /** @var ProjectDocumentContentDelivery $delivery */
        $delivery = $result['delivery'];
        $headRequest = $request->isMethod('HEAD');
        if ($headRequest && is_resource($delivery->stream)) {
            fclose($delivery->stream);
        }
        $response = response()->streamDownload(function () use ($delivery, $complete, $headRequest): void {
            if ($headRequest) {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }

                return;
            }
            try {
                $bytesSent = fpassthru($delivery->stream);
                $complete->execute($delivery, $bytesSent, connection_aborted() !== 0);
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

        return $response;
    }

    private function safeFilename(string $filename): string
    {
        $basename = basename(str_replace('\\', '/', $filename));
        $safe = preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'project-document';
        $safe = trim($safe);

        return $safe === '' ? 'project-document' : mb_substr($safe, 0, 180);
    }

    private function error(string $code, int $status, bool $retryable): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'retryable' => $retryable],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
