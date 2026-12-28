<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Http\PaymentRulesInput;
use App\Modules\Payments\Services\PaymentRuleChanges;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/** Agreeing payment rules on a contract that is already signed (spec 363, section 7). */
final class PaymentRuleChangeController extends Controller
{
    private const FIGURES = ['work_minor', 'advance_paid_minor', 'advance_recovered_minor', 'retention_held_minor'];

    public function show(Request $request, string $contractId, PaymentRuleChanges $changes): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $changes->read($user, $contractId) : ['status' => 'not-found'];
        if ($result['status'] !== 'ok') {
            return $this->error('NOT_FOUND', 'The payment rules of this contract are unavailable.', 404);
        }

        return response()->json(['data' => $result['data'] ?? []], 200, ['Cache-Control' => 'private, no-store']);
    }

    public function prepare(Request $request, string $contractId, PaymentRuleChanges $changes): JsonResponse
    {
        $body = $request->json()->all();
        $figures = $body['starting_figures'] ?? null;
        $validator = Validator::make($body, [
            'command_id' => ['required', 'uuid'], 'expected_rules_version' => ['required', 'integer', 'min:0'], 'rules' => ['required', 'array'],
            'starting_figures' => ['present', 'nullable', 'array:'.implode(',', self::FIGURES)],
            ...array_fill_keys(array_map(static fn (string $key): string => 'starting_figures.'.$key, self::FIGURES), ['required_with:starting_figures', 'integer', 'min:0', 'max:99999999999999']),
        ]);
        if (array_diff(array_keys($body), ['command_id', 'expected_rules_version', 'rules', 'starting_figures']) !== [] || $validator->fails() || $figures === []) {
            return $this->error('VALIDATION_FAILED', 'The request has missing, unsupported or invalid fields.', 422);
        }
        // Whether the recovery percentage fits is decided with the contract's own figures, not here.
        $checked = PaymentRulesInput::check($body['rules'], (int) ($body['rules']['recovery_basis_points'] ?? 0) > 0);
        if ($checked['rules'] === null) {
            return $this->error('VALIDATION_FAILED', 'The payment rules are invalid.', 422);
        }

        return $this->run($request, static fn (User $user): array => $changes->prepare($user, $contractId, [
            'command_id' => $body['command_id'], 'expected_rules_version' => (int) $body['expected_rules_version'], 'rules' => $checked['rules'],
            'starting_figures' => $figures === null ? null : [
                'work_minor' => (int) $figures['work_minor'], 'advance_paid_minor' => (int) $figures['advance_paid_minor'],
                'advance_recovered_minor' => (int) $figures['advance_recovered_minor'], 'retention_held_minor' => (int) $figures['retention_held_minor'],
            ],
        ]));
    }

    public function confirm(Request $request, string $contractId, string $proposalId, PaymentRuleChanges $changes): JsonResponse
    {
        $input = $this->answer($request);

        return $input === null ? $this->invalid() : $this->run($request, static fn (User $user): array => $changes->confirm($user, $contractId, $proposalId, $input));
    }

    public function refuse(Request $request, string $contractId, string $proposalId, PaymentRuleChanges $changes): JsonResponse
    {
        $input = $this->answer($request, true);

        return $input === null ? $this->invalid() : $this->run($request, static fn (User $user): array => $changes->refuse($user, $contractId, $proposalId, $input));
    }

    public function withdraw(Request $request, string $contractId, string $proposalId, PaymentRuleChanges $changes): JsonResponse
    {
        $input = $this->answer($request);

        return $input === null ? $this->invalid() : $this->run($request, static fn (User $user): array => $changes->withdraw($user, $contractId, $proposalId, $input));
    }

    /** @return array<string,string>|null */
    private function answer(Request $request, bool $withReason = false): ?array
    {
        $body = $request->json()->all();
        $rules = [
            'command_id' => ['required', 'uuid'], 'content_digest' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/'],
            ...($withReason ? ['reason' => ['required', 'string', 'max:2000']] : []),
        ];
        if (array_diff(array_keys($body), array_keys($rules)) !== [] || Validator::make($body, $rules)->fails()) {
            return null;
        }

        return ['command_id' => $body['command_id'], 'content_digest' => $body['content_digest'], ...($withReason ? ['reason' => trim($body['reason'])] : [])];
    }

    /** @param callable(User):array{status:string,id?:string} $command */
    private function run(Request $request, callable $command): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current authority is required.', 403);
        }
        $result = $command($user);

        return match ($result['status']) {
            'saved', 'replayed' => response()->json(['data' => ['id' => $result['id'] ?? null]], $result['status'] === 'saved' ? 201 : 200),
            'denied' => $this->error('FORBIDDEN', 'Your role cannot do this step.', 403),
            'not-found' => $this->error('NOT_FOUND', 'The payment rules are unavailable.', 404),
            'not-signed' => $this->error('NOT_SIGNED', 'The contract is not signed; its rules are set in the draft.', 409),
            'already-open' => $this->error('ALREADY_OPEN', 'New rules are already waiting for an answer.', 409),
            'already-answered' => $this->error('ALREADY_ANSWERED', 'These rules are not waiting for this answer.', 409),
            'outdated' => $this->error('OUTDATED', 'Another certificate was approved since; the starting figures must be prepared again.', 409),
            'content-changed' => $this->error('CONTENT_CHANGED', 'The rules changed since they were shown. Nothing was saved.', 409),
            'currency-missing' => $this->error('CURRENCY_MISSING', 'The contract has no currency.', 409),
            'advance-fixed' => $this->error('ADVANCE_FIXED', 'The advance was already approved, so its percentage cannot change.', 422),
            'advance-twice' => $this->error('ADVANCE_TWICE', 'An advance already paid is a starting figure and takes no percentage.', 422),
            'rules-exceed-work' => $this->error('RULES_EXCEED_WORK', 'The percentages take more than the work.', 422),
            'invalid-recovery' => $this->error('INVALID_RECOVERY', 'An advance needs a recovery percentage, and without one nothing is recovered.', 422),
            'invalid-figures' => $this->error('INVALID_FIGURES', 'The starting figures do not fit together.', 422),
            default => $this->error('VERSION_CONFLICT', 'The request conflicts with one already saved.', 409),
        };
    }

    private function invalid(): JsonResponse
    {
        return $this->error('VALIDATION_FAILED', 'The request has missing, unsupported or invalid fields.', 422);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
