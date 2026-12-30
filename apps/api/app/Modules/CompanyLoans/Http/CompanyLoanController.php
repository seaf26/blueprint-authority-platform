<?php

namespace App\Modules\CompanyLoans\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\CompanyLoans\LoanRules;
use App\Modules\CompanyLoans\Loans;
use App\Modules\CompanyPeople\PeopleValues;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** HR part 6: loans and advances (spec 379). The app keeps the record; it moves no money and suggests no limit. */
final class CompanyLoanController extends Controller
{
    private const ERRORS = [
        'denied' => ['FORBIDDEN', 'This needs a role you do not have.', 403],
        'own' => ['OWN_LOAN', 'Nobody answers for themselves.', 403],
        'invalid' => ['VALIDATION_FAILED', 'Some of the values cannot be accepted.', 422],
        'conflict' => ['VERSION_CONFLICT', 'The record changed. Reload and try again.', 409],
        'no-rules' => ['NO_RULES', 'The company has not confirmed the most that may be taken from a salary.', 409],
        'no-approver' => ['NO_APPROVER', 'Somebody other than the person must be able to check, approve and record this.', 409],
        'not-working' => ['NOT_WORKING', 'The person does not work here now.', 409],
        'one-open' => ['ONE_OPEN', 'There is already a request that is not paid yet.', 409],
        'over-limit' => ['OVER_LIMIT', 'A month of this plan takes more than the company allows.', 409],
        'check-again' => ['CHECK_AGAIN', 'The company limit changed. HR checks the plan again first.', 409],
        'more-than-left' => ['MORE_THAN_LEFT', 'This is more than what is left.', 409],
        'recorded' => ['ALREADY_RECORDED', 'That month already has an entry.', 409],
        'limit-unseen' => ['LIMIT_NOT_SEEN', 'More was taken in that month than the company allows. Confirm that this was seen.', 409],
        'inaccessible' => ['NOT_FOUND', 'Not available.', 404],
    ];

    public function __construct(private readonly Loans $loans, private readonly LoanRules $rules) {}

    public function index(Request $request): JsonResponse
    {
        return $this->respond($this->loans->overview($this->user($request)));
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
        return $this->with($request, ['request'], fn (array $input): array => $this->loans->ask($this->user($request), $input['request']));
    }

    public function show(Request $request, string $loanId): JsonResponse
    {
        return $this->respond($this->loans->show($this->user($request), $loanId));
    }

    public function check(Request $request, string $loanId): JsonResponse
    {
        return $this->with($request, ['firstMonth', 'months', 'payMinor', 'recordVersion'], fn (array $input): array => $this->loans->check($this->user($request), $loanId, $input['months'], $input['firstMonth'], $input['payMinor'], $input['recordVersion']));
    }

    public function approve(Request $request, string $loanId): JsonResponse
    {
        return $this->with($request, ['recordVersion'], fn (array $input): array => $this->loans->approve($this->user($request), $loanId, $input['recordVersion']));
    }

    public function refuse(Request $request, string $loanId): JsonResponse
    {
        return $this->with($request, ['reason', 'recordVersion'], fn (array $input): array => $this->loans->refuse($this->user($request), $loanId, $input['reason'], $input['recordVersion']));
    }

    public function sendBack(Request $request, string $loanId): JsonResponse
    {
        return $this->with($request, ['reason', 'recordVersion'], fn (array $input): array => $this->loans->sendBack($this->user($request), $loanId, $input['reason'], $input['recordVersion']));
    }

    public function withdraw(Request $request, string $loanId): JsonResponse
    {
        return $this->with($request, ['recordVersion'], fn (array $input): array => $this->loans->withdraw($this->user($request), $loanId, $input['recordVersion']));
    }

    public function pay(Request $request, string $loanId): JsonResponse
    {
        return $this->with($request, ['paidOn', 'recordVersion'], fn (array $input): array => $this->loans->pay($this->user($request), $loanId, $input['paidOn'], $input['recordVersion']));
    }

    public function undoPaid(Request $request, string $loanId): JsonResponse
    {
        return $this->with($request, ['reason', 'recordVersion'], fn (array $input): array => $this->loans->undoPaid($this->user($request), $loanId, $input['reason'], $input['recordVersion']));
    }

    public function repay(Request $request, string $loanId): JsonResponse
    {
        return $this->with($request, ['entry', 'recordVersion'], fn (array $input): array => $this->loans->repay($this->user($request), $loanId, $input['entry'], $input['recordVersion']));
    }

    public function takeOut(Request $request, string $loanId): JsonResponse
    {
        return $this->with($request, ['entryId', 'reason', 'recordVersion'], fn (array $input): array => $this->loans->takeOut($this->user($request), $loanId, $input['entryId'], $input['reason'], $input['recordVersion']));
    }

    /**
     * @param  list<string>  $keys  sorted
     * @param  callable(array<string,mixed>):array<string,mixed>  $action
     */
    private function with(Request $request, array $keys, callable $action): JsonResponse
    {
        $input = $request->json()->all();
        $accepted = PeopleValues::hasExactly($input, $keys)
            && (! in_array('recordVersion', $keys, true) || (is_int($input['recordVersion']) && $input['recordVersion'] >= 1));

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
