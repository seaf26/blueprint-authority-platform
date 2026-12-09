<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\FieldDrawingCompareSources;
use App\Modules\Site\Services\FieldDrawingMarkups;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Markups on a contract's field drawing (spec 348). */
final class FieldDrawingMarkupController extends Controller
{
    /** About 300 shapes of hand drawing; the web app keeps far below this. */
    private const MAX_BODY_BYTES = 524288;

    public function index(Request $request, string $contractId, string $shopDrawingId, FieldDrawingMarkups $markups): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $items = $markups->list($user, $contractId, $shopDrawingId);

        return $items === null ? $this->error('FIELD_DRAWING_NOT_FOUND', 404) : $this->data($items);
    }

    /** Spec 348 phase 6: what this field drawing can be compared with. */
    public function compareSources(Request $request, string $contractId, string $shopDrawingId, FieldDrawingCompareSources $sources): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $sources->list($user, $contractId, $shopDrawingId);

        return $result === null ? $this->error('FIELD_DRAWING_NOT_FOUND', 404) : $this->data($result);
    }

    /** Spec 348 phase 6: the file of one compare source. */
    public function compareSourceContent(Request $request, string $contractId, string $shopDrawingId, string $kind, string $sourceId, FieldDrawingCompareSources $sources): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $sources->open($user, $contractId, $shopDrawingId, $kind, $sourceId);
        if ($result['status'] === 'unavailable') {
            return $this->error('EVIDENCE_UNAVAILABLE', 503);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('FIELD_DRAWING_NOT_FOUND', 404);
        }
        $stream = $result['stream'];

        return response()->streamDownload(function () use ($stream): void {
            try {
                fpassthru($stream);
            } finally {
                if (is_resource($stream)) {
                    fclose($stream);
                }
            }
        }, 'compare-source.pdf', [
            'Content-Type' => 'application/octet-stream',
            'Content-Length' => (string) $result['expectedBytes'],
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
            'Pragma' => 'no-cache',
        ]);
    }

    /** Spec 348 phase 5: may a pin on this drawing start an NCR or an RFI for the caller. */
    public function raiseOptions(Request $request, string $contractId, string $shopDrawingId, FieldDrawingMarkups $markups): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        if (! Str::isUuid($contractId) || ! Str::isUuid($shopDrawingId)) {
            return $this->error('FIELD_DRAWING_NOT_FOUND', 404);
        }
        $options = $markups->raiseOptions($user, $contractId, $shopDrawingId);

        return $options === null ? $this->error('FIELD_DRAWING_NOT_FOUND', 404) : $this->data($options);
    }

    public function store(Request $request, string $contractId, string $shopDrawingId, FieldDrawingMarkups $markups): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        if (strlen((string) $request->getContent()) > self::MAX_BODY_BYTES || ! $this->onlyKeys($request, ['markupId', 'fileVersionId', 'page', 'shapes', 'replacesMarkupId'])
            || Validator::make($request->all(), [
                'markupId' => ['required', 'uuid'],
                'fileVersionId' => ['required', 'uuid'],
                'page' => ['required', 'integer', 'min:1', 'max:2000'],
                'shapes' => ['present', 'array'],
                'replacesMarkupId' => ['nullable', 'uuid'],
            ])->fails()) {
            return $this->error('VALIDATION_FAILED', 422);
        }
        $result = $markups->create($user, $contractId, $shopDrawingId, [
            'markupId' => (string) $request->input('markupId'),
            'fileVersionId' => (string) $request->input('fileVersionId'),
            'page' => (int) $request->input('page'),
            'shapes' => $request->input('shapes'),
            'replacesMarkupId' => $request->input('replacesMarkupId'),
        ]);

        return match ($result['status']) {
            'created' => $this->data($result['markup'], 201),
            'replayed' => $this->data($result['markup']),
            'invalid' => $this->error('MARKUP_INVALID', 422),
            'conflict' => $this->error('MARKUP_CONFLICT', 409),
            default => $this->error('FIELD_DRAWING_NOT_FOUND', 404),
        };
    }

    public function update(Request $request, string $contractId, string $shopDrawingId, string $markupId, FieldDrawingMarkups $markups): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        if (strlen((string) $request->getContent()) > self::MAX_BODY_BYTES || ! $this->onlyKeys($request, ['recordVersion', 'shapes'])
            || Validator::make($request->all(), ['recordVersion' => ['required', 'integer', 'min:1'], 'shapes' => ['present', 'array']])->fails()) {
            return $this->error('VALIDATION_FAILED', 422);
        }
        $result = $markups->update($user, $contractId, $shopDrawingId, $markupId, (int) $request->input('recordVersion'), $request->input('shapes'));

        return match ($result['status']) {
            'updated' => $this->data($result['markup']),
            'invalid' => $this->error('MARKUP_INVALID', 422),
            'conflict' => $this->error('MARKUP_CHANGED', 409),
            default => $this->error('MARKUP_NOT_FOUND', 404),
        };
    }

    public function share(Request $request, string $contractId, string $shopDrawingId, string $markupId, FieldDrawingMarkups $markups): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        if (! $this->onlyKeys($request, ['recordVersion']) || Validator::make($request->all(), ['recordVersion' => ['required', 'integer', 'min:1']])->fails()) {
            return $this->error('VALIDATION_FAILED', 422);
        }
        $result = $markups->share($user, $contractId, $shopDrawingId, $markupId, (int) $request->input('recordVersion'));

        return match ($result['status']) {
            'shared', 'replayed' => $this->data($result['markup']),
            'conflict' => $this->error('MARKUP_CHANGED', 409),
            default => $this->error('MARKUP_NOT_FOUND', 404),
        };
    }

    public function discard(Request $request, string $contractId, string $shopDrawingId, string $markupId, FieldDrawingMarkups $markups): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        if (! $this->onlyKeys($request, ['recordVersion']) || Validator::make($request->all(), ['recordVersion' => ['required', 'integer', 'min:1']])->fails()) {
            return $this->error('VALIDATION_FAILED', 422);
        }

        return match ($markups->discard($user, $contractId, $shopDrawingId, $markupId, (int) $request->input('recordVersion'))) {
            'discarded' => $this->data(['markupId' => $markupId, 'discarded' => true]),
            'conflict' => $this->error('MARKUP_CHANGED', 409),
            default => $this->error('MARKUP_NOT_FOUND', 404),
        };
    }

    /** @param list<string> $allowed */
    private function onlyKeys(Request $request, array $allowed): bool
    {
        return array_diff(array_keys($request->json()->all()), $allowed) === [];
    }

    private function data(mixed $data, int $status = 200): JsonResponse
    {
        return response()->json(['data' => $data], $status, ['Cache-Control' => 'private, no-store, max-age=0']);
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => 'The drawing markup could not be read or saved.', 'retryable' => false], 'meta' => ['correlation_id' => (string) Str::uuid()]], $status, ['Cache-Control' => 'private, no-store, max-age=0']);
    }
}
