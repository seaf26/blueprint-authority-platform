<?php

namespace App\Modules\CompanyRates\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\CompanyRates\Assistant\SuggestBoqRateItems;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/** Spec 355: AI suggestions of rate-library items for BOQ lines in a price build-up. Wording and units only. */
final class BoqRateSuggestionsController extends Controller
{
    public function show(Request $request, string $buildupId, SuggestBoqRateItems $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }
        $result = $assistant->availability($user, $buildupId);
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        return response()->json(['data' => ['available' => $result['available'], 'remainingThisMonth' => $result['remainingThisMonth']]]);
    }

    public function suggest(Request $request, string $buildupId, SuggestBoqRateItems $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }
        if (array_diff(array_keys($request->all()), ['lines', 'locale']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only lines and locale are accepted.', 422);
        }
        $validator = Validator::make($request->all(), [
            'lines' => ['required', 'array', 'list', 'min:1', 'max:'.SuggestBoqRateItems::MAX_LINES],
            'lines.*' => ['array:line,ref,description,unit'],
            'lines.*.line' => ['required', 'integer', 'min:0', 'max:499', 'distinct'],
            'lines.*.ref' => ['nullable', 'string', 'max:40'],
            'lines.*.description' => ['required', 'string', 'min:1', 'max:600'],
            'lines.*.unit' => ['nullable', 'string', 'max:20'],
            'locale' => ['nullable', 'in:en,ar'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The lines are invalid.', 422);
        }
        $lines = array_map(static fn (array $line): array => [
            'line' => (int) $line['line'],
            'ref' => isset($line['ref']) ? trim((string) $line['ref']) : null,
            'description' => trim((string) $line['description']),
            'unit' => isset($line['unit']) ? trim((string) $line['unit']) : null,
        ], (array) $request->input('lines'));

        $result = $assistant->suggest($user, $buildupId, $lines, $request->input('locale') === 'ar' ? 'ar' : 'en');

        return match ($result['status']) {
            'ready' => response()->json(['data' => [
                'suggestions' => $result['suggestions'],
                'noMatch' => $result['noMatch'],
                'remainingThisMonth' => $result['remainingThisMonth'],
            ]]),
            'empty-library' => $this->error('RATE_LIBRARY_EMPTY', 'The company rate library has no items yet.', 422),
            'declined' => $this->error('ASSISTANT_DECLINED', 'The assistant could not match these lines.', 422),
            'limit-reached' => $this->error('ASSISTANT_LIMIT_REACHED', 'This company has used its assistant answers for this month.', 429),
            'model-failed' => $this->error('ASSISTANT_UNAVAILABLE', 'The assistant did not answer. Try again.', 503, true),
            'unavailable' => $this->error('ASSISTANT_DISABLED', 'The assistant is turned off.', 404),
            default => $this->notFound(),
        };
    }

    private function notFound(): JsonResponse
    {
        return $this->error('RATE_SUGGESTIONS_NOT_FOUND', 'Rate suggestions are unavailable for the current account.', 404);
    }

    private function error(string $code, string $message, int $status, bool $retryable = false): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $retryable]], $status);
    }
}
