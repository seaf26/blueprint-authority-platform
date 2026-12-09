<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\TenderPrequalificationQuestionnaire;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Pre-qualification questions (spec 345): the owner sets them, the contractor answers, the evaluator reads. */
final class TenderPrequalificationQuestionnaireController extends Controller
{
    public function questions(Request $request, string $tenderId, TenderPrequalificationQuestionnaire $questionnaire): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $questionnaire->forOwner($user, $tenderId) : ['status' => 'inaccessible']);
    }

    public function setQuestions(Request $request, string $tenderId, TenderPrequalificationQuestionnaire $questionnaire): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        if (! $user instanceof User || array_keys($input) === [] || array_diff(array_keys($input), ['questions', 'recordVersion']) !== []
            || ! is_int($input['recordVersion'] ?? null) || $input['recordVersion'] < 0 || ! array_key_exists('questions', $input)) {
            return $this->error('VALIDATION_FAILED', 'Send questions and recordVersion.', 422);
        }

        return $this->respond($questionnaire->setQuestions($user, $tenderId, $input['questions'], $input['recordVersion']));
    }

    public function answers(Request $request, string $tenderId, TenderPrequalificationQuestionnaire $questionnaire): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $questionnaire->forContractor($user, $tenderId) : ['status' => 'inaccessible']);
    }

    public function saveAnswers(Request $request, string $tenderId, TenderPrequalificationQuestionnaire $questionnaire): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        if (! $user instanceof User || array_diff(array_keys($input), ['answers', 'recordVersion']) !== []
            || ! is_int($input['recordVersion'] ?? null) || $input['recordVersion'] < 0 || ! is_array($input['answers'] ?? null)) {
            return $this->error('VALIDATION_FAILED', 'Send answers and recordVersion.', 422);
        }

        return $this->respond($questionnaire->saveAnswers($user, $tenderId, $input['answers'], $input['recordVersion']));
    }

    public function evaluation(Request $request, string $tenderId, TenderPrequalificationQuestionnaire $questionnaire): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $questionnaire->forEvaluator($user, $tenderId) : ['status' => 'inaccessible']);
    }

    /** @param  array{status:string,result?:array<string,mixed>}  $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'ready', 'saved' => response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store'),
            'conflict' => $this->error('VERSION_CONFLICT', 'Someone changed this first. Reload and try again.', 409),
            'locked' => $this->error('LOCKED', 'The questions are fixed once a contractor submits pre-qualification; answers are fixed while an attempt is under review or has passed.', 409),
            'invalid' => $this->error('VALIDATION_FAILED', 'Some values are not allowed.', 422),
            'denied' => $this->error('FORBIDDEN', 'Your role on this tender does not allow this.', 403),
            default => $this->error('NOT_FOUND', 'The pre-qualification questions are not available.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
