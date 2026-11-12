<?php

namespace App\Modules\ControlledEvidence\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedEvidenceExportRequest;
use App\Modules\ControlledEvidence\Services\StreamScopedEvidenceFileVersion;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class StreamScopedEvidenceFileVersionController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $fileVersionId, StreamScopedEvidenceFileVersion $stream): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401, false);
        }

        $input = $request->query();
        $keys = array_keys($input);
        sort($keys);
        if ($keys !== ['businessVersion', 'owningRecordId', 'owningRecordType']
            && $keys !== ['businessVersion', 'contractId', 'owningRecordId', 'owningRecordType']) {
            return $this->error('EVIDENCE_NOT_FOUND', 404, false);
        }
        $validator = Validator::make($input, [
            'owningRecordType' => ['required', 'string', 'regex:/^[a-z][a-z0-9.-]{1,63}$/'],
            'owningRecordId' => ['required', 'uuid'],
            'businessVersion' => ['required', 'integer', 'min:1', 'max:2147483647'],
            'contractId' => ['sometimes', 'uuid'],
        ]);
        if ($validator->fails()) {
            return $this->error('EVIDENCE_NOT_FOUND', 404, false);
        }

        $result = $stream->execute($user, new ScopedEvidenceExportRequest(
            projectId: $projectId,
            fileVersionId: $fileVersionId,
            owningRecordType: $input['owningRecordType'],
            owningRecordId: $input['owningRecordId'],
            businessVersion: (int) $input['businessVersion'],
            contractId: $input['contractId'] ?? null,
        ));
        if ($result['status'] === 'unavailable') {
            return $this->error('SOURCE_UNAVAILABLE', 503, true);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('EVIDENCE_NOT_FOUND', 404, false);
        }

        $delivery = $result['delivery'];
        $headRequest = $request->isMethod('HEAD');
        if ($headRequest && is_resource($delivery->stream)) {
            fclose($delivery->stream);
        }

        return response()->streamDownload(function () use ($delivery, $stream, $headRequest): void {
            if ($headRequest) {
                if (is_resource($delivery->stream)) {
                    fclose($delivery->stream);
                }

                return;
            }
            try {
                $bytesSent = fpassthru($delivery->stream);
                $stream->recordCompleted($delivery, $bytesSent, connection_aborted() !== 0);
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
        $safe = preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'evidence';
        $safe = trim($safe);

        return $safe === '' ? 'evidence' : mb_substr($safe, 0, 180);
    }

    private function error(string $code, int $status, bool $retryable): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'retryable' => $retryable],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
