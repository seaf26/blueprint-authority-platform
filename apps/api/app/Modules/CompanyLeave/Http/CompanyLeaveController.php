<?php

namespace App\Modules\CompanyLeave\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\CompanyLeave\LeaveDays;
use App\Modules\CompanyLeave\LeavePapers;
use App\Modules\CompanyLeave\LeaveRequests;
use App\Modules\CompanyLeave\LeaveTypes;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\HeaderUtils;

/** HR part 4: leave (spec 377). The company enters its own types and days; nothing about pay is worked out. */
final class CompanyLeaveController extends Controller
{
    private const ERRORS = [
        'denied' => ['FORBIDDEN', 'This needs a role you do not have.', 403],
        'own' => ['OWN_LEAVE', 'Nobody answers for themselves.', 403],
        'invalid' => ['VALIDATION_FAILED', 'Some of the values cannot be accepted.', 422],
        'conflict' => ['VERSION_CONFLICT', 'The record changed. Reload and try again.', 409],
        'same-name' => ['SAME_NAME', 'The company already has a leave type with this name.', 409],
        'too-many' => ['TOO_MANY_TYPES', 'The company has too many leave types.', 409],
        'type-off' => ['TYPE_NOT_OFFERED', 'This leave type is not confirmed for that year.', 409],
        'two-years' => ['TWO_YEARS', 'Ask for each year separately.', 409],
        'no-days' => ['NO_DAYS', 'None of these days is counted as leave.', 409],
        'no-manager' => ['NO_MANAGER', 'Nobody can answer this request yet. HR chooses a manager first.', 409],
        'overlap' => ['OVERLAP', 'Another request already covers some of these days.', 409],
        'not-enough' => ['NOT_ENOUGH_DAYS', 'There are not enough days left.', 409],
        'days-missing' => ['DAYS_NOT_ENTERED', 'The days of this person are not entered for that year.', 409],
        'uncovered' => ['TASKS_NOT_COVERED', 'Tasks are due on these dates and nobody covers them.', 409],
        'unavailable' => ['FILE_UNAVAILABLE', 'The file could not be read.', 503],
        'inaccessible' => ['NOT_FOUND', 'Not available.', 404],
    ];

    public function __construct(
        private readonly LeaveRequests $requests, private readonly LeavePapers $papers, private readonly LeaveTypes $types,
        private readonly LeaveDays $days, private readonly CompanyPeopleAccess $people,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->respond($this->requests->overview($this->user($request)));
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
        return $this->with($request, ['coverPersonId', 'recordVersion', 'uncoveredSeen'], fn (array $input): array => $this->requests->agree($this->user($request), $requestId, $input['coverPersonId'], $input['uncoveredSeen'], $input['recordVersion']));
    }

    public function refuse(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['reason', 'recordVersion'], fn (array $input): array => $this->requests->refuse($this->user($request), $requestId, $input['reason'], $input['recordVersion']));
    }

    public function confirm(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['days', 'note', 'recordVersion'], fn (array $input): array => $this->requests->confirm($this->user($request), $requestId, $input['days'], $input['note'], $input['recordVersion']));
    }

    public function withdraw(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['recordVersion'], fn (array $input): array => $this->requests->withdraw($this->user($request), $requestId, $input['recordVersion']));
    }

    public function cancel(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['reason', 'recordVersion'], fn (array $input): array => $this->requests->cancel($this->user($request), $requestId, $input['reason'], $input['recordVersion']));
    }

    public function endEarly(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['days', 'lastDay', 'reason', 'recordVersion'], fn (array $input): array => $this->requests->endEarly($this->user($request), $requestId, $input['lastDay'], $input['days'], $input['reason'], $input['recordVersion']));
    }

    public function storePaper(Request $request, string $requestId): JsonResponse
    {
        $file = $request->file('file');
        $fields = $request->except('file');
        $accepted = $file instanceof UploadedFile && PeopleValues::hasExactly($fields, ['record_version']) && is_string($fields['record_version']) && preg_match('/^[1-9]\d{0,8}$/', $fields['record_version']) === 1;

        return $this->respond($accepted ? $this->papers->add($this->user($request), $requestId, $file, (int) $fields['record_version']) : ['status' => 'invalid']);
    }

    public function removePaper(Request $request, string $requestId): JsonResponse
    {
        return $this->with($request, ['recordVersion'], fn (array $input): array => $this->papers->remove($this->user($request), $requestId, $input['recordVersion']));
    }

    public function paperContent(Request $request, string $requestId): JsonResponse|Response
    {
        $file = $this->papers->open($this->user($request), $requestId);
        if ($file['status'] !== 'ready') {
            return $this->respond($file);
        }
        $fallback = trim((string) preg_replace('/[^A-Za-z0-9._ -]+/', '_', $file['name'])) ?: 'paper';

        return response($file['bytes'], 200, [
            'Content-Type' => $file['mediaType'], 'Content-Length' => (string) strlen($file['bytes']),
            'Content-Disposition' => HeaderUtils::makeDisposition('inline', $file['name'], $fallback),
            'Cache-Control' => 'private, no-store, max-age=0', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function types(Request $request): JsonResponse
    {
        return $this->respond($this->types->show($this->user($request)));
    }

    public function enterType(Request $request): JsonResponse
    {
        return $this->with($request, ['type', 'typeId'], fn (array $input): array => $this->types->enter($this->user($request), $input['typeId'], $input['type']));
    }

    public function decideType(Request $request, string $versionId): JsonResponse
    {
        return $this->with($request, ['confirm', 'recordVersion'], fn (array $input): array => $this->types->decide($this->user($request), $versionId, $input['confirm'], $input['recordVersion']));
    }

    public function people(Request $request): JsonResponse
    {
        return $this->respond($this->days->people($this->user($request), $this->year($request)));
    }

    public function person(Request $request, string $personId): JsonResponse
    {
        return $this->respond($this->days->show($this->user($request), $personId, $this->year($request)));
    }

    public function changeDays(Request $request, string $personId): JsonResponse
    {
        return $this->with($request, ['change'], fn (array $input): array => $this->days->change($this->user($request), $personId, $input['change']));
    }

    public function chooseManager(Request $request, string $personId): JsonResponse
    {
        return $this->with($request, ['managerId'], fn (array $input): array => $this->days->chooseManager($this->user($request), $personId, $input['managerId']));
    }

    /** The year in the address, this year when there is none, and 0 (refused) for anything else. */
    private function year(Request $request): int
    {
        $year = $request->query('year');

        return $year === null ? $this->people->today()->year : (is_string($year) && preg_match('/^20\d{2}$/', $year) === 1 ? (int) $year : 0);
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
