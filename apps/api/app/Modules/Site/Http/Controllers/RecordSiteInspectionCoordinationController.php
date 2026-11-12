<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteInspectionCoordination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class RecordSiteInspectionCoordinationController extends Controller
{
    public function __invoke(Request $request, string $projectId, SiteInspectionCoordination $coordination): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current RE coordination authority is required.', 403);
        }
        $input = $request->all();
        $provided = array_keys($input);
        sort($provided);
        $expected = ['commandId', 'contractorInstructions', 'decisionType', 'inspectionRefs', 'reason'];
        sort($expected);
        if ($provided !== $expected
            || ! is_array($input['inspectionRefs'] ?? null)
            || ! array_is_list($input['inspectionRefs'])
            || count($input['inspectionRefs']) !== 2
            || ! is_array($input['contractorInstructions'] ?? null)
            || array_is_list($input['contractorInstructions'])) {
            return $this->error('VALIDATION_FAILED', 'The coordination request shape is invalid.', 400);
        }

        $validator = Validator::make($input, [
            'commandId' => ['required', 'uuid'],
            'decisionType' => ['required', 'in:sequence,joint-inspection,release-condition'],
            'reason' => ['required', 'string', 'min:1', 'max:4000'],
            'inspectionRefs' => ['required', 'array', 'size:2'],
            'inspectionRefs.*' => ['required', 'array:recordId,businessVersion'],
            'inspectionRefs.*.recordId' => ['required', 'uuid', 'distinct'],
            'inspectionRefs.*.businessVersion' => ['required', 'integer', 'min:1'],
        ]);
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 'The coordination request is invalid.', 400);
        }
        $instructions = $input['contractorInstructions'];
        foreach ($instructions as $companyId => $instruction) {
            if (! is_string($companyId) || ! Str::isUuid($companyId)
                || ! is_string($instruction) || trim($instruction) === '' || mb_strlen($instruction) > 2000) {
                return $this->error('VALIDATION_FAILED', 'Each affected Contractor needs one bounded instruction.', 400);
            }
        }

        $result = $coordination->record($user, $projectId, [
            'command_id' => $input['commandId'],
            'decision_type' => $input['decisionType'],
            'reason' => trim($input['reason']),
            'inspection_refs' => array_map(static fn (array $ref): array => [
                'recordId' => $ref['recordId'],
                'businessVersion' => (int) $ref['businessVersion'],
            ], $input['inspectionRefs']),
            'contractor_instructions' => $instructions,
        ]);

        return match ($result['status']) {
            'recorded' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'Current RE coordination authority is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The overlap sources or command changed.', 409),
            'invalid' => $this->error('VALIDATION_FAILED', 'Instructions must address exactly both affected Contractor companies.', 400),
            default => $this->error('NOT_FOUND', 'The requested coordination record cannot be created.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
