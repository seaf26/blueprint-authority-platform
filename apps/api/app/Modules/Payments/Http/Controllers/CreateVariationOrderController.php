<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\VariationOrderLifecycle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class CreateVariationOrderController extends Controller
{
    public function __invoke(Request $request, string $contractId, VariationOrderLifecycle $lifecycle): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contract authority is required.', 403);
        }
        $body = $request->all();
        if (array_keys($body) !== ['command'] || ! is_array($body['command'] ?? null)) {
            return $this->error('VALIDATION_FAILED', 'The request must contain one command.', 400);
        }
        $command = $body['command'];
        $keys = array_keys($command);
        sort($keys);
        $expected = ['changedScope', 'commandId', 'commandType', 'contractBusinessVersion', 'currency', 'estimatedValue', 'evidenceFileVersionIds', 'origin', 'reason', 'timeImpact', 'workItemId'];
        if ($keys !== $expected) {
            return $this->error('VALIDATION_FAILED', 'The command contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($command, [
            'commandId' => ['required', 'uuid'], 'commandType' => ['required', 'in:payments.variation-order.raise'],
            'contractBusinessVersion' => ['required', 'integer', 'min:1'], 'workItemId' => ['required', 'uuid'],
            'origin' => ['required', 'string', 'not_regex:/^\s*$/', 'max:2000'], 'reason' => ['required', 'string', 'not_regex:/^\s*$/', 'max:4000'],
            'changedScope' => ['required', 'string', 'not_regex:/^\s*$/', 'max:8000'],
            'estimatedValue' => ['required', 'string', 'max:128', 'regex:/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/'],
            'currency' => ['required', 'string', 'not_regex:/^\s*$/', 'min:1', 'max:32'], 'timeImpact' => ['required', 'string', 'not_regex:/^\s*$/', 'max:2000'],
            'evidenceFileVersionIds' => ['required', 'array', 'min:1', 'max:20'], 'evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 'Variation proposal facts or exact source selectors are invalid.', 400);
        }
        $result = $lifecycle->raise($user, [
            'command_id' => $command['commandId'], 'contract_id' => $contractId,
            'contract_business_version' => (int) $command['contractBusinessVersion'], 'work_item_id' => $command['workItemId'],
            'origin' => trim($command['origin']), 'reason' => trim($command['reason']), 'changed_scope' => trim($command['changedScope']),
            'estimated_value' => $command['estimatedValue'], 'currency' => trim($command['currency']), 'time_impact' => trim($command['timeImpact']),
            'evidence_file_version_ids' => $command['evidenceFileVersionIds'],
        ]);

        return $this->respond($result, ['created' => 201, 'replayed' => 200]);
    }

    /**
     * @param  array{status:string,result?:array<string,mixed>}  $result
     * @param  array{created:int,replayed:int}  $success
     */
    private function respond(array $result, array $success): JsonResponse
    {
        return match ($result['status']) {
            'created', 'replayed' => response()->json(['data' => $result['result']], $success[$result['status']]),
            'denied' => $this->error('FORBIDDEN', 'The current Contractor Site Manager or appointed RE grant is required.', 403),
            'source-changed' => $this->error('VERSION_CONFLICT', 'The exact current Contract or Contract work item is unavailable.', 409),
            'retry-conflict' => $this->error('VERSION_CONFLICT', 'The command ID is already bound to different facts.', 409),
            default => $this->error('NOT_FOUND', 'The Contract variation proposal is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
