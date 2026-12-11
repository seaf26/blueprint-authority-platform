<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\Assistant\SummarisePrequalAnswers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/** Spec 354: AI summary of one contractor's pre-qualification answers, for the owner's technical evaluator. Not kept. */
final class SummarisePrequalAnswersController extends Controller
{
    public function show(Request $request, string $tenderId, SummarisePrequalAnswers $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }
        $result = $assistant->availability($user, $tenderId);
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        return response()->json(['data' => ['available' => $result['available'], 'remainingThisMonth' => $result['remainingThisMonth']]]);
    }

    public function summarise(Request $request, string $tenderId, SummarisePrequalAnswers $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }
        if (array_diff(array_keys($request->all()), ['registrationId', 'locale']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only registrationId and locale are accepted.', 422);
        }
        $validator = Validator::make($request->all(), [
            'registrationId' => ['required', 'uuid'],
            'locale' => ['nullable', 'in:en,ar'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The request is invalid.', 422);
        }

        $result = $assistant->summarise($user, $tenderId, (string) $request->input('registrationId'), $request->input('locale') === 'ar' ? 'ar' : 'en');

        return match ($result['status']) {
            'ready' => response()->json(['data' => [
                'overview' => $result['overview'],
                'facts' => $result['facts'],
                'gaps' => $result['gaps'],
                'remainingThisMonth' => $result['remainingThisMonth'],
            ]]),
            'nothing-to-summarise' => $this->error('PREQUAL_SUMMARY_NO_ANSWERS', 'This contractor has not answered any question yet.', 422),
            'declined' => $this->error('ASSISTANT_DECLINED', 'The assistant could not summarise these answers.', 422),
            'limit-reached' => $this->error('ASSISTANT_LIMIT_REACHED', 'This company has used its assistant answers for this month.', 429),
            'model-failed' => $this->error('ASSISTANT_UNAVAILABLE', 'The assistant did not answer. Try again.', 503, true),
            'unavailable' => $this->error('ASSISTANT_DISABLED', 'The assistant is turned off.', 404),
            default => $this->notFound(),
        };
    }

    private function notFound(): JsonResponse
    {
        return $this->error('PREQUAL_SUMMARY_NOT_FOUND', 'The pre-qualification summary is unavailable for the current account.', 404);
    }

    private function error(string $code, string $message, int $status, bool $retryable = false): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $retryable]], $status);
    }
}
