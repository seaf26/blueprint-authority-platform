<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ExecutionConsultantAppointments;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Throwable;

final class ExecutionConsultantAppointmentsController extends Controller
{
    public function index(Request $request, string $contractId, ExecutionConsultantAppointments $appointments): JsonResponse
    {
        $result = $appointments->list($this->user($request), $contractId);

        return $result['status'] === 'ok' ? $this->ok(['items' => $result['items'] ?? [], 'can_manage' => $result['can_manage'] ?? false]) : $this->denial($result['status']);
    }

    public function store(Request $request, string $contractId, ExecutionConsultantAppointments $appointments): JsonResponse
    {
        $body = $request->json()->all();
        if (array_diff(array_keys($body), ['consultant_company_id', 'valid_until']) !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown fields are not accepted.', 422);
        }
        $validator = Validator::make($body, [
            'consultant_company_id' => ['required', 'uuid'],
            'valid_until' => ['sometimes', 'nullable', 'string', 'date'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The request is invalid.', 422, $validator->errors()->toArray());
        }
        try {
            $until = isset($body['valid_until']) ? CarbonImmutable::parse($body['valid_until'], 'UTC') : null;
        } catch (Throwable) {
            return $this->error('INVALID_REQUEST', 'valid_until is not a valid date.', 422);
        }

        $result = $appointments->appoint($this->user($request), $contractId, $body['consultant_company_id'], $until);

        return match ($result['status']) {
            'created' => $this->ok($result['item'] ?? [], 201),
            'exists' => $this->ok($result['item'] ?? [], 200),
            default => $this->denial($result['status']),
        };
    }

    public function end(Request $request, string $contractId, string $appointmentId, ExecutionConsultantAppointments $appointments): JsonResponse
    {
        $result = $appointments->end($this->user($request), $contractId, $appointmentId);

        return $result['status'] === 'ended' ? $this->ok($result['item'] ?? []) : $this->denial($result['status']);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }

    private function denial(string $status): JsonResponse
    {
        return match ($status) {
            'inaccessible', 'not-found' => $this->error('NOT_FOUND', 'The contract or appointment was not found.', 404),
            'invalid-company' => $this->error('INVALID_COMPANY', 'The company must be an active Consultant company.', 422),
            'invalid-period' => $this->error('INVALID_PERIOD', 'valid_until must be in the future and within eight years.', 422),
            'contract-closed' => $this->error('CONTRACT_CLOSED', 'Execution Consultants can only be appointed while the contract is Draft or Active.', 409),
            default => $this->error('FORBIDDEN', 'Current Owner Project Manager authority for this contract is required.', 403),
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
        return response()->json(['error' => array_filter(['code' => $code, 'message' => $message, 'retryable' => false, 'details' => $details])], $status)
            ->header('Cache-Control', 'private, no-store');
    }
}
