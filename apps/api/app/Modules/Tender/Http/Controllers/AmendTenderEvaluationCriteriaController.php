<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\AmendTenderEvaluationCriteria;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AmendTenderEvaluationCriteriaController extends Controller
{
    public function __invoke(Request $request, string $tenderId, AmendTenderEvaluationCriteria $service): JsonResponse
    {
        $allowed = ['expected_configuration_version', 'package_version', 'addendum_number', 'addendum_version', 'criteria'];
        if (array_diff(array_keys($request->all()), $allowed) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $submittedCriteria = $request->input('criteria');
        if (is_array($submittedCriteria) && collect($submittedCriteria)->contains(
            static fn (mixed $criterion): bool => is_array($criterion) && ($criterion['category'] ?? null) === 'financial',
        )) {
            return $this->error('TENDER_EVALUATION_CONFIGURATION_INVALID', 422);
        }
        $input = $request->validate([
            'expected_configuration_version' => ['required', 'integer', 'min:1'],
            'package_version' => ['required', 'integer', 'min:1'],
            'addendum_number' => ['required', 'integer', 'min:1'],
            'addendum_version' => ['required', 'integer', 'min:1'],
            'criteria' => ['required', 'array', 'min:2', 'max:100'],
            'criteria.*.criterion_id' => ['required', 'string', 'min:1', 'max:80', 'distinct'],
            'criteria.*.category' => ['required', 'in:technical'],
            'criteria.*.label' => ['required', 'string', 'min:1', 'max:240'],
            'criteria.*.label_ar' => ['sometimes', 'nullable', 'string', 'min:1', 'max:240'],
            'criteria.*.weight' => ['required', 'numeric', 'min:0', 'max:100'],
            'criteria.*.minimum_score' => ['required', 'numeric'],
            'criteria.*.maximum_score' => ['required', 'numeric'],
            'criteria.*.evidence_required' => ['required', 'boolean'],
        ]);
        foreach ($input['criteria'] as $criterion) {
            if (array_diff(array_keys($criterion), ['criterion_id', 'category', 'label', 'label_ar', 'weight', 'minimum_score', 'maximum_score', 'evidence_required']) !== []) {
                return $this->error('INVALID_REQUEST', 422);
            }
        }

        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 422);
        }
        $outcome = $service->execute($user, $tenderId, $input + ['command_id' => $commandId]);

        return match ($outcome['status']) {
            'amended' => response()->json(['data' => $outcome['data']], 201),
            'replayed' => response()->json(['data' => $outcome['data']]),
            'amendment-disabled' => $this->error('TENDER_CRITERIA_AMENDMENT_DISABLED', 422),
            'addendum-required' => $this->error('PUBLISHED_ADDENDUM_REQUIRED', 422),
            'invalid-configuration' => $this->error('TENDER_EVALUATION_CONFIGURATION_INVALID', 422),
            'stale' => $this->error('VERSION_CONFLICT', 409),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            'configuration-authority-stale' => $this->error('EVALUATION_AUTHORITY_STALE', 409),
            'configuration-missing' => $this->error('EVALUATION_CONFIGURATION_REQUIRED', 422),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 404),
            'denied' => $this->error('FORBIDDEN', 403),
            default => $this->error('SOURCE_UNAVAILABLE', 503),
        };
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => $status === 409]], $status);
    }
}
