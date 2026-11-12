<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DownloadDesignConceptFile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DownloadDesignConceptFileController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $conceptId, string $fileVersionId, DownloadDesignConceptFile $download): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $download->execute($user, $projectId, $conceptId, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('EVIDENCE_UNAVAILABLE', 503);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('CONCEPT_FILE_NOT_FOUND', 404);
        }

        $stream = $result['stream'];
        $filename = basename(str_replace('\\', '/', $result['filename']));
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $filename) ?? 'concept-evidence');
        $filename = $filename === '' ? 'concept-evidence' : mb_substr($filename, 0, 180);
        $auditContext = $result['audit_context'];
        $mediaType = preg_match('/^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/', $result['media_type']) === 1
            ? $result['media_type']
            : 'application/octet-stream';
        $headRequest = $request->isMethod('HEAD');
        if ($headRequest && is_resource($stream)) {
            fclose($stream);
        }

        return response()->stream(function () use ($stream, $auditContext, $download, $headRequest): void {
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
        }, 200, [
            'Content-Type' => $mediaType,
            'Content-Length' => (string) $result['expected_bytes'],
            'Content-Disposition' => 'inline; filename="'.addcslashes($filename, '"\\').'"',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "sandbox; default-src 'none'; frame-ancestors 'self'",
            'Cache-Control' => 'private, no-store, max-age=0',
            'Pragma' => 'no-cache',
        ]);
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => 'The concept file is unavailable.', 'retryable' => $status === 503],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }
}
