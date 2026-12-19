<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\TenderOpeningAward;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/** Opening session, price files, minutes, award and Letter of Award for one tender. */
final class TenderOpeningAwardController extends Controller
{
    public function show(Request $request, string $tenderId, TenderOpeningAward $workflow): JsonResponse
    {
        $result = $workflow->read($this->user($request), $tenderId);

        return $result['status'] === 'ok' ? $this->ok($result['data'] ?? []) : $this->failure($result);
    }

    public function open(Request $request, string $tenderId, TenderOpeningAward $workflow): JsonResponse
    {
        if ($request->json()->all() !== []) {
            return $this->error('INVALID_REQUEST', 'This command takes no fields.', 422);
        }
        $result = $workflow->open($this->user($request), $tenderId);

        return $result['status'] === 'opened' ? $this->ok($result['data'] ?? [], ($result['data']['outcome'] ?? '') === 'opened' ? 201 : 200) : $this->failure($result);
    }

    public function price(Request $request, string $tenderId, string $bidId, TenderOpeningAward $workflow): JsonResponse|Response
    {
        $result = $workflow->price($this->user($request), $tenderId, $bidId);
        if ($result['status'] !== 'ok') {
            return $this->failure($result);
        }

        return response($result['bytes'] ?? '', 200, [
            'Content-Type' => $result['mime'] ?? 'application/octet-stream',
            'Content-Disposition' => 'attachment; filename="'.($result['filename'] ?? 'financial-offer.bin').'"',
            'Content-Length' => (string) strlen($result['bytes'] ?? ''),
            'Cache-Control' => 'private, no-store, max-age=0',
            'Pragma' => 'no-cache',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function recordMinutes(Request $request, string $tenderId, TenderOpeningAward $workflow): JsonResponse
    {
        $body = $request->json()->all();
        if (array_diff(array_keys($body), ['entries', 'notes']) !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown fields are not accepted.', 422);
        }
        $validator = Validator::make($body, [
            'entries' => ['required', 'array', 'min:1', 'max:200'],
            'entries.*' => ['required', 'array:bid_id,total_minor,currency,remarks'],
            'entries.*.bid_id' => ['required', 'uuid'],
            'entries.*.total_minor' => ['required', 'integer', 'min:0', 'max:9007199254740991'],
            'entries.*.currency' => ['required', 'string', 'regex:/^[A-Z]{3}$/'],
            'entries.*.remarks' => ['present', 'nullable', 'string', 'max:500'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:5000'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The request is invalid.', 422, $validator->errors()->toArray());
        }
        $result = $workflow->recordMinutes($this->user($request), $tenderId, array_values($body['entries']), $body['notes'] ?? null);

        return $result['status'] === 'recorded' ? $this->ok($result['data'] ?? [], 201) : $this->failure($result);
    }

    public function confirmMinutes(Request $request, string $tenderId, string $minutesId, TenderOpeningAward $workflow): JsonResponse
    {
        $result = $workflow->confirmMinutes($this->user($request), $tenderId, $minutesId);

        return $result['status'] === 'confirmed' ? $this->ok($result['data'] ?? []) : $this->failure($result);
    }

    public function award(Request $request, string $tenderId, TenderOpeningAward $workflow): JsonResponse
    {
        $body = $request->json()->all();
        if (array_diff(array_keys($body), ['bid_id', 'reason', 'differs_reason']) !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown fields are not accepted.', 422);
        }
        $validator = Validator::make($body, ['bid_id' => ['required', 'uuid'], 'reason' => ['required', 'string', 'min:3', 'max:2000'], 'differs_reason' => ['sometimes', 'nullable', 'string', 'max:2000']]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'A bid and a reason are required.', 422, $validator->errors()->toArray());
        }
        $result = $workflow->award($this->user($request), $tenderId, $body['bid_id'], trim($body['reason']), isset($body['differs_reason']) ? (string) $body['differs_reason'] : null);

        return $result['status'] === 'awarded' ? $this->ok($result['data'] ?? [], 201) : $this->failure($result);
    }

    public function recommend(Request $request, string $tenderId, TenderOpeningAward $workflow): JsonResponse
    {
        $body = $request->json()->all();
        if (array_diff(array_keys($body), ['bid_id', 'reason']) !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown fields are not accepted.', 422);
        }
        $validator = Validator::make($body, ['bid_id' => ['required', 'uuid'], 'reason' => ['required', 'string', 'min:3', 'max:2000']]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'A bid and a reason are required.', 422, $validator->errors()->toArray());
        }
        $result = $workflow->recommend($this->user($request), $tenderId, $body['bid_id'], trim($body['reason']));

        return $result['status'] === 'recommended' ? $this->ok($result['data'] ?? [], 201) : $this->failure($result);
    }

    public function answerRecommendation(Request $request, string $tenderId, string $recommendationId, TenderOpeningAward $workflow): JsonResponse
    {
        $body = $request->json()->all();
        if (array_diff(array_keys($body), ['agrees', 'note']) !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown fields are not accepted.', 422);
        }
        $validator = Validator::make($body, ['agrees' => ['required', 'boolean'], 'note' => ['sometimes', 'nullable', 'string', 'max:2000']]);
        $note = isset($body['note']) ? trim((string) $body['note']) : '';
        if ($validator->fails() || (($body['agrees'] ?? null) === false && $note === '')) {
            return $this->error('INVALID_REQUEST', 'Say whether you agree; disagreeing needs a note.', 422);
        }
        $result = $workflow->respondToRecommendation($this->user($request), $tenderId, $recommendationId, (bool) $body['agrees'], $note === '' ? null : $note);

        return $result['status'] === 'answered' ? $this->ok($result['data'] ?? []) : $this->failure($result);
    }

    public function letter(Request $request, string $tenderId, TenderOpeningAward $workflow): JsonResponse
    {
        $result = $workflow->readLetter($this->user($request), $tenderId);

        return $result['status'] === 'ok' ? $this->ok($result['data'] ?? []) : $this->failure($result);
    }

    public function respond(Request $request, string $tenderId, TenderOpeningAward $workflow): JsonResponse
    {
        $body = $request->json()->all();
        if (array_diff(array_keys($body), ['decision', 'reason']) !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown fields are not accepted.', 422);
        }
        $validator = Validator::make($body, ['decision' => ['required', 'in:accept,decline'], 'reason' => ['sometimes', 'nullable', 'string', 'max:2000']]);
        if ($validator->fails() || ($body['decision'] === 'decline' && trim((string) ($body['reason'] ?? '')) === '')) {
            return $this->error('INVALID_REQUEST', 'A decision is required; declining needs a reason.', 422);
        }
        $result = $workflow->respond($this->user($request), $tenderId, $body['decision'], isset($body['reason']) ? trim((string) $body['reason']) : null);

        return $result['status'] === 'responded' ? $this->ok($result['data'] ?? []) : $this->failure($result);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }

    /** @param array{status:string,data?:array<string,mixed>} $result */
    private function failure(array $result): JsonResponse
    {
        $details = isset($result['data']['blockers']) ? ['blockers' => $result['data']['blockers']] : null;

        return match ($result['status']) {
            'inaccessible', 'not-found' => $this->error('NOT_FOUND', 'The tender or record was not found.', 404),
            'not-opened' => $this->error('NOT_OPENED', 'The envelopes have not been opened yet.', 409),
            'guard-failed' => $this->error('OPENING_BLOCKED', 'The opening prerequisites are not satisfied.', 422, $details),
            'invalid-entries' => $this->error('INVALID_MINUTES', 'The minutes must cover every opened bid with one currency.', 422),
            'award-issued' => $this->error('AWARD_ISSUED', 'A Letter of Award is already active, so the minutes can no longer change.', 409),
            'not-latest' => $this->error('MINUTES_SUPERSEDED', 'Only the latest minutes version can be confirmed.', 409),
            'minutes-not-final' => $this->error('MINUTES_NOT_FINAL', 'Every attendee must confirm the latest minutes before an award.', 409),
            'already-awarded' => $this->error('ALREADY_AWARDED', 'A Letter of Award is already active for this tender.', 409),
            'invalid-bid' => $this->error('INVALID_BID', 'Choose an opened bid that has not already declined.', 422),
            'not-assessed' => $this->error('BID_NOT_ASSESSED', 'This bid has not been technically assessed yet.', 422),
            'below-pass-mark' => $this->error('BID_BELOW_PASS_MARK', 'This bid scored below the technical pass mark.', 422),
            'not-open' => $this->error('LETTER_NOT_OPEN', 'The Letter of Award has already been answered.', 409),
            'differs-reason-required' => $this->error('DIFFERS_REASON_REQUIRED', 'Say why you differ from the committee recommendation.', 422),
            'recommendation-superseded' => $this->error('RECOMMENDATION_SUPERSEDED', 'The chair has changed the recommendation; answer the latest one.', 409),
            'already-answered' => $this->error('ALREADY_ANSWERED', 'You have already answered this recommendation.', 409),
            'source-unavailable' => $this->error('SOURCE_UNAVAILABLE', 'The financial offer could not be opened.', 503),
            default => $this->error('FORBIDDEN', 'Current authority for this tender step is required.', 403),
        };
    }

    /** @param array<string,mixed> $data */
    private function ok(array $data, int $status = 200): JsonResponse
    {
        return response()->json([
            'data' => $data,
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status)->header('Cache-Control', 'private, no-store');
    }

    /** @param array<string,mixed>|null $details */
    private function error(string $code, string $message, int $status, ?array $details = null): JsonResponse
    {
        return response()->json(['error' => array_filter(['code' => $code, 'message' => $message, 'retryable' => $status === 503, 'details' => $details])], $status)
            ->header('Cache-Control', 'private, no-store');
    }
}
