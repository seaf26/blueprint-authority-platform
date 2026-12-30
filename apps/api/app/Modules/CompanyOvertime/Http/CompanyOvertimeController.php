<?php

namespace App\Modules\CompanyOvertime\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\CompanyOvertime\OvertimeMonths;
use App\Modules\CompanyOvertime\OvertimeRequests;
use App\Modules\CompanyOvertime\OvertimeRules;
use App\Modules\CompanyPeople\PeopleValues;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** HR part 5: overtime (spec 378). Hours only; the company enters its own rules, and nothing about pay is worked out. */
final class CompanyOvertimeController extends Controller
{
    private const ERRORS = [
        'denied' => ['FORBIDDEN', 'This needs a role you do not have.', 403],
        'own' => ['OWN_OVERTIME', 'Nobody answers for themselves.', 403],
        'invalid' => ['VALIDATION_FAILED', 'Some of the values cannot be accepted.', 422],
        'conflict' => ['VERSION_CONFLICT', 'The record changed. Reload and try again.', 409],
        'no-rules' => ['NO_RULES', 'The company has no confirmed overtime rules for that month.', 409],
        'no-manager' => ['NO_MANAGER', 'Nobody can answer this request yet. HR chooses a manager first.', 409],
        'not-working' => ['NOT_WORKING', 'The person does not work here on that day.', 409],
        'on-leave' => ['ON_LEAVE', 'The person is on approved leave that day.', 409],
        'overlap' => ['OVERLAP', 'There is already overtime at that time or of that kind.', 409],
        'over-limit' => ['OVER_LIMIT', 'This passes the most overtime hours the company allows.', 409],
        'limit-unseen' => ['LIMIT_NOT_SEEN', 'This passes the most overtime hours the company allows. Confirm that this was seen.', 409],
        'month-checked' => ['MONTH_CHECKED', 'HR already checked that month.', 409],
        'month-open' => ['MONTH_NOT_ENDED', 'The month has not ended.', 409],
        'unsettled' => ['STILL_WAITING', 'Something in this month still waits for an answer or an attendance time.', 409],
        'inaccessible' => ['NOT_FOUND', 'Not available.', 404],
    ];

    public function __construct(private readonly OvertimeRequests $requests, private readonly OvertimeRules $rules, private readonly OvertimeMonths $months) {}

    public function index(Request $request): JsonResponse
    {
        return $this->respond($this->requests->overview($this->user($request)));
    }

    public function rules(Request $request): JsonResponse
    {
        return $this->respond($this->rules->show($this->user($request)));
    }

    public function enterRules(Request $request): JsonResponse
    {
        return $this->with($request, ['rules'], fn (array $input): array => $this->rules->enter($this->user($request), $input['rules']));
    }

    public function decideRules(Request $request, string $versionId): JsonResponse
    {
        return $this->with($request, ['confirm', 'recordVersion'], fn (array $input): array => $this->rules->decide($this->user($request), $versionId, $input['confirm'], $input['recordVersion']));
    }

    public function ask(Request $request): JsonResponse
    {
        return $this->with($request, ['request'], fn (array $input): array => $this->requests->ask($this->user($request), $input['request']));
    }

    public function show(Request $request, string $requestId): JsonResponse
    {
        return $this->respond($this->requests->show($this->user($request), $requestId));
    }

    public function agree(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['from', 'limitSeen', 'recordVersion', 'to'], fn (array $input): array => $this->requests->agree($this->user($request), $requestId, $input['from'], $input['to'], $input['limitSeen'], $input['recordVersion']));
    }

    public function refuse(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['reason', 'recordVersion'], fn (array $input): array => $this->requests->refuse($this->user($request), $requestId, $input['reason'], $input['recordVersion']));
    }

    public function withdraw(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['recordVersion'], fn (array $input): array => $this->requests->withdraw($this->user($request), $requestId, $input['recordVersion']));
    }

    public function callOff(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['reason', 'recordVersion'], fn (array $input): array => $this->requests->callOff($this->user($request), $requestId, $input['reason'], $input['recordVersion']));
    }

    public function answerExtra(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['accept', 'limitSeen', 'minutes', 'reason', 'recordVersion'], fn (array $input): array => $this->requests->answerExtra($this->user($request), $requestId, $input['accept'], $input['minutes'], $input['reason'], $input['limitSeen'], $input['recordVersion']));
    }

    public function sendBack(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['reason', 'recordVersion'], fn (array $input): array => $this->requests->sendBack($this->user($request), $requestId, $input['reason'], $input['recordVersion']));
    }

    public function month(Request $request, string $month): JsonResponse
    {
        return $this->respond($this->months->list($this->user($request), $month));
    }

    public function personMonth(Request $request, string $month, string $personId): JsonResponse
    {
        return $this->respond($this->months->show($this->user($request), $month, $personId));
    }

    /** Version 0: the month of this person was never checked. */
    public function checkMonth(Request $request, string $month, string $personId): JsonResponse
    {
        return $this->with($request, ['recordVersion', 'total'], fn (array $input): array => $this->months->check($this->user($request), $month, $personId, $input['total'], $input['recordVersion']), 0);
    }

    public function reopenMonth(Request $request, string $month, string $personId): JsonResponse
    {
        return $this->with($request, ['reason', 'recordVersion'], fn (array $input): array => $this->months->reopen($this->user($request), $month, $personId, $input['reason'], $input['recordVersion']));
    }

    /**
     * @param  list<string>  $keys  sorted
     * @param  callable(array<string,mixed>):array<string,mixed>  $action
     */
    private function with(Request $request, array $keys, callable $action, int $leastVersion = 1): JsonResponse
    {
        $input = $request->json()->all();
        $accepted = PeopleValues::hasExactly($input, $keys)
            && (! in_array('recordVersion', $keys, true) || (is_int($input['recordVersion']) && $input['recordVersion'] >= $leastVersion));

        return $this->respond($accepted ? $action($input) : ['status' => 'invalid']);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }

    /** @param array<string,mixed> $result */
    private function respond(array $result): JsonResponse
    {
        if ($result['status'] === 'ok') {
            return response()->json(['data' => $result['data']])->header('Cache-Control', 'private, no-store');
        }
        [$code, $message, $status] = self::ERRORS[$result['status']] ?? self::ERRORS['inaccessible'];

        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status)->header('Cache-Control', 'private, no-store');
    }
}
