<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\VariationOrderLifecycle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class DecideVariationOrderController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $variationOrderId, string $decisionRole, VariationOrderLifecycle $lifecycle): JsonResponse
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
        $expected = ['commandId', 'commandType', 'contractBusinessVersion', 'decision', 'rationale', 'target'];
        if ($keys !== $expected) {
            return $this->error('VALIDATION_FAILED', 'The command contains unsupported or missing fields.', 400);
        }
        $type = $decisionRole === 're-scope' ? 'payments.variation-order.re-scope-decision' : 'payments.variation-order.owner-value-decision';
        $validator = Validator::make($command, [
            'commandId' => ['required', 'uuid'], 'commandType' => ['required', 'in:'.$type],
            'contractBusinessVersion' => ['required', 'integer', 'min:1'],
            'target' => ['required', 'array:recordType,recordId,businessVersion'], 'target.recordType' => ['required', 'in:variation-order'],
            'target.recordId' => ['required', 'uuid'], 'target.businessVersion' => ['required', 'integer', 'min:1'],
            'decision' => ['required', 'in:approved,rejected'], 'rationale' => ['required', 'string', 'not_regex:/^\s*$/', 'min:1', 'max:4000'],
        ]);
        if ($validator->fails() || $command['target']['recordId'] !== $variationOrderId) {
            return $this->error('VALIDATION_FAILED', 'The exact variation version or decision facts are invalid.', 400);
        }
        $result = $lifecycle->decide($user, [
            'command_id' => $command['commandId'], 'contract_id' => $contractId, 'variation_order_id' => $variationOrderId,
            'expected_business_version' => (int) $command['target']['businessVersion'],
            'contract_business_version' => (int) $command['contractBusinessVersion'],
            'decision' => $command['decision'], 'rationale' => trim($command['rationale']),
        ], $decisionRole);

        return match ($result['status']) {
            'decided', 'replayed' => response()->json(['data' => $result['result']], 202),
            'denied' => $this->error('FORBIDDEN', $decisionRole === 're-scope'
                ? 'The current appointed RE decision grant is required.' : 'The current Owner CEO value-decision grant is required.', 403),
            'decision-already-recorded' => $this->error('VERSION_CONFLICT', 'A decision for this role and exact proposal version is already recorded.', 409),
            'source-changed' => $this->error('VERSION_CONFLICT', 'The exact Contract, work item, or proposal version is stale.', 409),
            'retry-conflict' => $this->error('VERSION_CONFLICT', 'The command ID is already bound to different facts.', 409),
            default => $this->error('NOT_FOUND', 'The Contract variation proposal is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
