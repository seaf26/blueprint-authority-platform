<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ConcreteQuantityTracker;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Poured concrete against the contract quantity (spec 343): the view, and the consultant's over-contract tolerance. */
final class ConcreteQuantityController extends Controller
{
    public function show(Request $request, string $contractId, ConcreteQuantityTracker $tracker): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $tracker->forUser($user, $contractId) : ['status' => 'inaccessible']);
    }

    public function tolerance(Request $request, string $contractId, ConcreteQuantityTracker $tracker): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        if (! $user instanceof User || $keys !== ['recordVersion', 'tolerancePercent'] || ! is_int($input['recordVersion']) || $input['recordVersion'] < 0) {
            return $this->error('VALIDATION_FAILED', 'Send recordVersion and tolerancePercent (0–100, or null to clear).', 422);
        }

        return $this->respond($tracker->setTolerance($user, $contractId, $input['tolerancePercent'], $input['recordVersion']));
    }

    /** @param  array{status:string,result?:array<string,mixed>}  $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'ready', 'saved' => response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store'),
            'conflict' => $this->error('VERSION_CONFLICT', 'The setting changed. Reload and try again.', 409),
            'invalid' => $this->error('VALIDATION_FAILED', 'The tolerance must be between 0 and 100 %, or empty.', 422),
            'denied' => $this->error('FORBIDDEN', 'Only the consultant site or resident engineer can set the tolerance.', 403),
            default => $this->error('NOT_FOUND', 'The concrete view is not available.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
