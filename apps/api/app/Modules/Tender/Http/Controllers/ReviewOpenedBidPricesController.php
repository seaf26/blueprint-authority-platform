<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\Assistant\ReviewOpenedBidPrices;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Spec 361: AI review of the opened bid prices for the committee chair, procurement manager and CEO. Saved, never in the award report. */
final class ReviewOpenedBidPricesController extends Controller
{
    public function show(Request $request, string $tenderId, ReviewOpenedBidPrices $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }
        if (array_diff(array_keys($request->query()), ['version']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only version is accepted.', 422);
        }
        $version = $request->query('version');
        if ($version !== null && (! is_string($version) || preg_match('/^[1-9]\d{0,5}$/', $version) !== 1)) {
            return $this->error('INVALID_REQUEST', 'The version is invalid.', 422);
        }
        $result = $assistant->show($user, $tenderId, $version === null ? null : (int) $version);

        return $result['status'] === 'ready' ? $this->data($result) : $this->notFound();
    }

    public function write(Request $request, string $tenderId, ReviewOpenedBidPrices $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }
        if (array_diff(array_keys($request->all()), ['locale']) !== [] || ! in_array($request->input('locale', 'en'), ['en', 'ar'], true)) {
            return $this->error('INVALID_REQUEST', 'Only locale (en or ar) is accepted.', 422);
        }
        $result = $assistant->write($user, $tenderId, $request->input('locale') === 'ar' ? 'ar' : 'en');

        return match ($result['status']) {
            'ready' => $this->data($result, 201),
            'nothing-priced' => $this->error('PRICE_REVIEW_NOTHING_PRICED', 'No opened bid has prices from the BOQ sheet.', 422),
            'declined' => $this->error('ASSISTANT_DECLINED', 'The assistant could not review these prices.', 422),
            'limit-reached' => $this->error('ASSISTANT_LIMIT_REACHED', 'This company has used its assistant answers for this month.', 429),
            'model-failed' => $this->error('ASSISTANT_UNAVAILABLE', 'The assistant did not answer. Try again.', 503, true),
            'unavailable' => $this->error('ASSISTANT_DISABLED', 'The assistant is turned off.', 404),
            default => $this->notFound(),
        };
    }

    /** @param array<string,mixed> $result */
    private function data(array $result, int $status = 200): JsonResponse
    {
        unset($result['status']);

        return response()->json(['data' => $result], $status)->header('Cache-Control', 'private, no-store');
    }

    private function notFound(): JsonResponse
    {
        return $this->error('PRICE_REVIEW_NOT_FOUND', 'The AI price review is unavailable for the current account.', 404);
    }

    private function error(string $code, string $message, int $status, bool $retryable = false): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $retryable]], $status);
    }
}
