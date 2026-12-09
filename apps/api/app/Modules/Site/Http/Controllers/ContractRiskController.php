<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ContractRisks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Risk register of a contract (spec 344): list, raise, change (closing and reopening included). */
final class ContractRiskController extends Controller
{
    public function index(Request $request, string $contractId, ContractRisks $risks): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $risks->overview($user, $contractId) : ['status' => 'inaccessible']);
    }

    public function store(Request $request, string $contractId, ContractRisks $risks): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('VALIDATION_FAILED', 'Send the risk fields.', 422);
        }

        return $this->respond($risks->raise($user, $contractId, $request->json()->all()));
    }

    public function update(Request $request, string $contractId, string $riskId, ContractRisks $risks): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $version = $input['recordVersion'] ?? null;
        unset($input['recordVersion']);
        if (! $user instanceof User || ! is_int($version) || $version < 1) {
            return $this->error('VALIDATION_FAILED', 'Send recordVersion and the risk fields.', 422);
        }

        return $this->respond($risks->update($user, $contractId, $riskId, $input, $version));
    }

    /** @param  array{status:string,result?:array<string,mixed>}  $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'created' => response()->json(['data' => $result['result'] ?? []], 201)->header('Cache-Control', 'private, no-store'),
            'ready', 'saved' => response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store'),
            'conflict' => $this->error('VERSION_CONFLICT', 'The risk changed. Reload and try again.', 409),
            'invalid' => $this->error('VALIDATION_FAILED', 'Some values are not allowed in the risk.', 422),
            'denied' => $this->error('FORBIDDEN', 'Only the person who raised the risk, its owner, the owner\'s project manager or the resident engineer can change it; only the last two can close it.', 403),
            default => $this->error('NOT_FOUND', 'The risk register is not available.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
