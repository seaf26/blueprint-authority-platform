<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ConfigureTenderEvaluation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ConfigureTenderEvaluationController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ConfigureTenderEvaluation $service): JsonResponse
    {
        $input = $request->validate([
            'commandId' => ['required', 'string', 'min:3', 'max:128'],
            'expectedVersion' => ['required', 'integer', 'min:0'],
            'packageVersion' => ['required', 'integer', 'min:1'],
            'amendmentAllowed' => ['required', 'boolean'],
            'criteria' => ['required', 'array', 'min:2', 'max:100'],
            'criteria.*.criterionId' => ['required', 'string', 'min:1', 'max:80', 'distinct'],
            'criteria.*.category' => ['required', 'in:technical'],
            'criteria.*.label' => ['required', 'string', 'min:1', 'max:240'],
            'criteria.*.labelAr' => ['sometimes', 'nullable', 'string', 'min:1', 'max:240'],
            'criteria.*.weight' => ['required', 'numeric', 'min:0', 'max:100'],
            'criteria.*.minimumScore' => ['required', 'numeric'],
            'criteria.*.maximumScore' => ['required', 'numeric'],
            'criteria.*.evidenceRequired' => ['required', 'boolean'],
            'committeeAccountIds' => ['required', 'array', 'min:1', 'max:100'],
            'committeeAccountIds.*' => ['required', 'uuid', 'distinct'],
            'approvalAccountIds' => ['required', 'array', 'min:1', 'max:100'],
            'approvalAccountIds.*' => ['required', 'uuid', 'distinct'],
            'alternativeMinimumAssessments' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:100'],
            'technicalPassMarkPercentage' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:100'],
            'alternativeDecisionAuthorityAccountId' => ['sometimes', 'nullable', 'uuid'],
        ]);
        if (array_diff(array_keys($request->all()), ['commandId', 'expectedVersion', 'packageVersion', 'amendmentAllowed', 'criteria', 'committeeAccountIds', 'approvalAccountIds', 'alternativeMinimumAssessments', 'alternativeDecisionAuthorityAccountId', 'technicalPassMarkPercentage']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        foreach ($input['criteria'] as $criterion) {
            if (array_diff(array_keys($criterion), ['criterionId', 'category', 'label', 'labelAr', 'weight', 'minimumScore', 'maximumScore', 'evidenceRequired']) !== []) {
                return $this->error('INVALID_REQUEST', 422);
            }
        }

        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $criteria = array_map(static fn (array $criterion): array => [
            'criterion_id' => $criterion['criterionId'], 'category' => $criterion['category'], 'label' => $criterion['label'],
            'label_ar' => $criterion['labelAr'] ?? null,
            'weight' => (float) $criterion['weight'], 'minimum_score' => (float) $criterion['minimumScore'],
            'maximum_score' => (float) $criterion['maximumScore'], 'evidence_required' => $criterion['evidenceRequired'],
        ], $input['criteria']);
        $result = $service->execute($user, $tenderId, [
            'command_id' => $input['commandId'], 'expected_version' => (int) $input['expectedVersion'],
            'package_version' => (int) $input['packageVersion'], 'criteria' => $criteria,
            'amendment_allowed' => (bool) $input['amendmentAllowed'],
            'committee_account_ids' => $input['committeeAccountIds'], 'approval_account_ids' => $input['approvalAccountIds'],
            'alternative_minimum_assessments' => isset($input['alternativeMinimumAssessments']) ? (int) $input['alternativeMinimumAssessments'] : null,
            'alternative_decision_authority_account_id' => $input['alternativeDecisionAuthorityAccountId'] ?? null,
            'technical_pass_mark_percentage' => isset($input['technicalPassMarkPercentage']) ? round((float) $input['technicalPassMarkPercentage'], 2) : null,
        ]);

        return match ($result['status']) {
            'created' => response()->json(['data' => $result['data']], 201),
            'replayed' => response()->json(['data' => $result['data']]),
            'invalid-configuration' => $this->error('TENDER_EVALUATION_CONFIGURATION_INVALID', 422),
            'version-conflict' => $this->error('VERSION_CONFLICT', 409),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 404),
            default => $this->error('FORBIDDEN', 403),
        };
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => $status === 409]], $status);
    }
}
