<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DownloadAssignedDesignTransmittalFile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadAssignedDesignTransmittalFileController extends Controller
{
    public function __invoke(
        Request $request,
        string $projectId,
        string $transmittalId,
        string $fileVersionId,
        DownloadAssignedDesignTransmittalFile $download,
    ): JsonResponse|StreamedResponse {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $result = $download->execute($user, $projectId, $transmittalId, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('EVIDENCE_UNAVAILABLE', 'Design evidence is temporarily unavailable.', 503);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('TRANSMITTAL_FILE_NOT_FOUND', 'Design transmittal evidence is unavailable.', 404);
        }

        $stream = $result['stream'];
        $expectedBytes = $result['expected_bytes'];
        $filename = basename(str_replace('\\', '/', $result['filename']));
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $filename) ?? 'design-evidence');
        $filename = $filename === '' ? 'design-evidence' : mb_substr($filename, 0, 180);
        $auditContext = $result['audit_context'];

        $headRequest = $request->isMethod('HEAD');
        if ($headRequest && is_resource($stream)) {
            fclose($stream);
        }

        return response()->streamDownload(function () use ($stream, $auditContext, $download, $headRequest): void {
            if ($headRequest) {
                if (is_resource($stream)) {
                    fclose($stream);
                }

                return;
            }
            try {
                $bytesSent = fpassthru($stream);
                $download->recordCompleted($auditContext, $stream, $bytesSent, connection_aborted() !== 0);
            } finally {
                if (is_resource($stream)) {
                    fclose($stream);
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

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 503],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
