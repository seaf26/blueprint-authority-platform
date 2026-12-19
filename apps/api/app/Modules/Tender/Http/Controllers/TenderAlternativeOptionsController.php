<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\Tender\Services\TenderAlternativeOptions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class TenderAlternativeOptionsController extends Controller
{
    public function index(Request $request, string $tenderId, string $bidId, TenderAlternativeOptions $options): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $options->list($user, $tenderId, $bidId);

        return $result['status'] === 'ready' ? response()->json(['data' => $result['data']]) : $this->error('TENDER_BID_NOT_FOUND', 404);
    }

    public function store(Request $request, string $tenderId, string $bidId, TenderAlternativeOptions $options): JsonResponse
    {
        $input = $request->validate(['title' => ['required', 'string', 'min:1', 'max:240'], 'rationale' => ['required', 'string', 'min:1', 'max:10000'], 'expected_package_version' => ['required', 'integer', 'min:1'], 'expected_bid_version' => ['required', 'integer', 'min:1']]);
        if (array_diff(array_keys($request->all()), ['title', 'rationale', 'expected_package_version', 'expected_bid_version']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $key = $this->commandKey($request);
        if ($key instanceof JsonResponse) {
            return $key;
        }
        $result = $options->create($user, $tenderId, $bidId, $key, [
            'title' => $input['title'], 'rationale' => $input['rationale'],
            'expected_package_version' => (int) $input['expected_package_version'], 'expected_bid_version' => (int) $input['expected_bid_version'],
        ]);

        return $this->mutationResponse($result);
    }

    public function evidence(Request $request, string $tenderId, string $bidId, string $alternativeId, TenderAlternativeOptions $options): JsonResponse
    {
        if (array_diff(array_merge(array_keys($request->input()), array_keys($request->allFiles())), ['file']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $request->validate(['file' => ['required', 'file']]);
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $key = $this->commandKey($request);
        if ($key instanceof JsonResponse) {
            return $key;
        }
        $file = $request->file('file');
        if (! $file instanceof UploadedFile) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $result = $options->upload($user, $tenderId, $bidId, $alternativeId, $key, $file);

        return $this->mutationResponse($result);
    }

    public function submit(Request $request, string $tenderId, string $bidId, string $alternativeId, TenderAlternativeOptions $options): JsonResponse
    {
        $input = $request->validate(['expected_alternative_version' => ['required', 'integer', 'min:1']]);
        if (array_diff(array_keys($request->all()), ['expected_alternative_version']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $key = $this->commandKey($request);
        if ($key instanceof JsonResponse) {
            return $key;
        }

        return $this->mutationResponse($options->submit($user, $tenderId, $bidId, $alternativeId, $key, (int) $input['expected_alternative_version']));
    }

    public function destroy(Request $request, string $tenderId, string $bidId, string $alternativeId, TenderAlternativeOptions $options): JsonResponse
    {
        $input = $request->validate(['expected_alternative_version' => ['required', 'integer', 'min:1']]);
        if (array_diff(array_keys($request->all()), ['expected_alternative_version']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $key = $this->commandKey($request);
        if ($key instanceof JsonResponse) {
            return $key;
        }

        return $this->mutationResponse($options->delete($user, $tenderId, $bidId, $alternativeId, $key, (int) $input['expected_alternative_version']));
    }

    public function requestCommitteeReview(Request $request, string $tenderId, string $bidId, string $alternativeId, TenderAlternativeOptions $options): JsonResponse
    {
        $input = $request->validate(['expected_alternative_version' => ['required', 'integer', 'min:1'], 'expected_configuration_version' => ['required', 'integer', 'min:1']]);
        if (array_diff(array_keys($request->all()), ['expected_alternative_version', 'expected_configuration_version']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $key = $this->commandKey($request);
        if ($key instanceof JsonResponse) {
            return $key;
        }

        return $this->mutationResponse($options->refer($user, $tenderId, $bidId, $alternativeId, $key, (int) $input['expected_alternative_version'], (int) $input['expected_configuration_version']));
    }

    public function assess(Request $request, string $tenderId, string $bidId, string $alternativeId, TenderAlternativeOptions $options): JsonResponse
    {
        $input = $request->validate(['expected_alternative_version' => ['required', 'integer', 'min:1'], 'decision' => ['required', 'in:compliant,non_compliant'], 'reason' => ['required', 'string', 'min:1', 'max:10000']]);
        if (array_diff(array_keys($request->all()), ['expected_alternative_version', 'decision', 'reason']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $key = $this->commandKey($request);
        if ($key instanceof JsonResponse) {
            return $key;
        }

        return $this->mutationResponse($options->assess($user, $tenderId, $bidId, $alternativeId, $key, (int) $input['expected_alternative_version'], $input['decision'], $input['reason']));
    }

    public function decide(Request $request, string $tenderId, string $bidId, string $alternativeId, TenderAlternativeOptions $options): JsonResponse
    {
        $input = $request->validate(['expected_alternative_version' => ['required', 'integer', 'min:1'], 'expected_configuration_version' => ['required', 'integer', 'min:1'], 'decision' => ['required', 'in:admissible,not_admissible'], 'reason' => ['required', 'string', 'min:1', 'max:10000']]);
        if (array_diff(array_keys($request->all()), ['expected_alternative_version', 'expected_configuration_version', 'decision', 'reason']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $key = $this->commandKey($request);
        if ($key instanceof JsonResponse) {
            return $key;
        }

        return $this->mutationResponse($options->decide($user, $tenderId, $bidId, $alternativeId, $key, (int) $input['expected_alternative_version'], (int) $input['expected_configuration_version'], $input['decision'], $input['reason']));
    }

    public function content(Request $request, string $tenderId, string $bidId, string $alternativeId, string $fileVersionId, TenderAlternativeOptions $options): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $headRequest = $request->isMethod('HEAD');
        $result = $options->download($user, $tenderId, $bidId, $alternativeId, $fileVersionId, $headRequest);
        if ($result['status'] === 'unavailable') {
            return $this->sourceUnavailable();
        }
        if ($result['status'] !== 'ready') {
            return $this->error('EVIDENCE_NOT_FOUND', 404);
        }
        $delivery = $result['delivery'];
        $expectedBytes = PrivateEvidenceStreamCompletion::expectedBytes($delivery['stream']);
        if ($expectedBytes === null) {
            if (is_resource($delivery['stream'])) {
                fclose($delivery['stream']);
            }

            return $this->sourceUnavailable();
        }
        $basename = basename(str_replace('\\', '/', $delivery['filename']));
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";]/u', '_', $basename) ?? 'alternative-evidence');
        if ($headRequest) {
            if (is_resource($delivery['stream'])) {
                fclose($delivery['stream']);
            }

            return response()->streamDownload(static function (): void {}, $filename === '' ? 'alternative-evidence' : mb_substr($filename, 0, 180), [
                'Content-Type' => 'application/octet-stream', 'Content-Length' => (string) $expectedBytes,
                'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache',
            ]);
        }

        return response()->streamDownload(function () use ($delivery, $options, $expectedBytes): void {
            try {
                $sent = fpassthru($delivery['stream']);
                if ($sent === $expectedBytes && ! connection_aborted()) {
                    $options->completed($delivery, $sent);
                }
            } finally {
                if (is_resource($delivery['stream'])) {
                    fclose($delivery['stream']);
                }
            }
        }, $filename === '' ? 'alternative-evidence' : mb_substr($filename, 0, 180), [
            'Content-Type' => 'application/octet-stream', 'Content-Length' => (string) $expectedBytes,
            'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache',
        ]);
    }

    private function commandKey(Request $request): string|JsonResponse
    {
        $key = $request->header('Idempotency-Key');

        return is_string($key) && preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $key) === 1 ? $key : $this->error('INVALID_IDEMPOTENCY_KEY', 422);
    }

    /** @param array<string,mixed> $result */
    private function mutationResponse(array $result): JsonResponse
    {
        return match ($result['status']) {
            'created' => response()->json(['data' => $result['data']], 201),
            'accepted' => response()->json(['data' => $result['data']], 201),
            'replayed' => response()->json(['data' => $result['data']]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            'stale' => $this->error('VERSION_CONFLICT', 409),
            'already-assessed' => $this->error('ASSESSMENT_ALREADY_RECORDED', 409),
            'disabled' => $this->error('ALTERNATIVES_DISABLED', 422),
            'blocked', 'decision-not-configured' => $this->error('ALTERNATIVE_REVIEW_NOT_READY', 422),
            'window-closed' => $this->error('TENDER_WINDOW_CLOSED', 422),
            'denied' => $this->error('FORBIDDEN', 403),
            'inaccessible' => $this->error('TENDER_ALTERNATIVE_NOT_FOUND', 404),
            default => $this->error('ALTERNATIVE_CONFIGURATION_UNAVAILABLE', 409),
        };
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => in_array($status, [409, 503], true)]], $status);
    }

    private function sourceUnavailable(): JsonResponse
    {
        return response()->json([
            'error' => ['code' => 'SOURCE_UNAVAILABLE', 'message' => 'Tender evidence is temporarily unavailable.', 'retryable' => true],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], 503);
    }
}
