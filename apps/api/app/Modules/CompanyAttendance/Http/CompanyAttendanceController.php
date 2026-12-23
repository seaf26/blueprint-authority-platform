<?php

namespace App\Modules\CompanyAttendance\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\CompanyAttendance\AttendanceDays;
use App\Modules\CompanyAttendance\AttendanceImport;
use App\Modules\CompanyAttendance\AttendancePeople;
use App\Modules\CompanyPeople\PeopleValues;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** HR part 2: attendance of a company's own people (spec 371). */
final class CompanyAttendanceController extends Controller
{
    private const ERRORS = [
        'denied' => ['FORBIDDEN', 'This needs a role you do not have.', 403],
        'invalid' => ['VALIDATION_FAILED', 'Some of the values cannot be accepted.', 422],
        'conflict' => ['VERSION_CONFLICT', 'The record changed. Reload and try again.', 409],
        'closed' => ['DAY_CLOSED', 'This day is closed. HR can correct it.', 409],
        'unmarked' => ['PEOPLE_NOT_MARKED', 'Mark everyone on the list first.', 409],
        'not-here' => ['PERSON_NOT_HERE', 'This person is not on the list of this place on this day.', 409],
        'already' => ['ALREADY_PRESSED', 'That is already recorded for today.', 409],
        'inaccessible' => ['NOT_FOUND', 'Not available.', 404],
    ];

    public function __construct(
        private readonly AttendanceDays $days,
        private readonly AttendancePeople $people,
        private readonly AttendanceImport $import,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->respond($this->days->overview($this->user($request)));
    }

    public function showDay(Request $request, string $placeId, string $day): JsonResponse
    {
        return $this->respond($this->days->show($this->user($request), $placeId, $day));
    }

    public function mark(Request $request, string $placeId, string $day): JsonResponse
    {
        $input = $this->input($request, ['marks']);

        return $this->respond($input === null ? ['status' => 'invalid']
            : $this->days->mark($this->user($request), $placeId, $day, $input['marks']));
    }

    public function close(Request $request, string $placeId, string $day): JsonResponse
    {
        $input = $this->versioned($request, ['recordVersion']);

        return $this->respond($input === null ? ['status' => 'invalid'] : $this->days->close($this->user($request), $placeId, $day, $input['recordVersion']));
    }

    public function correct(Request $request, string $placeId, string $day, string $personId): JsonResponse
    {
        $input = $this->versioned($request, ['correction', 'recordVersion']);

        return $this->respond($input === null ? ['status' => 'invalid']
            : $this->days->correct($this->user($request), $placeId, $day, $personId, $input['correction'], $input['recordVersion']));
    }

    public function press(Request $request): JsonResponse
    {
        $input = $this->input($request, ['action']);

        return $this->respond($input === null ? ['status' => 'invalid'] : $this->people->press($this->user($request), $input['action']));
    }

    public function month(Request $request, string $personId, string $month): JsonResponse
    {
        return $this->respond($this->people->month($this->user($request), $personId, $month));
    }

    public function giveReason(Request $request, string $markId): JsonResponse
    {
        $input = $this->versioned($request, ['reason', 'recordVersion']);

        return $this->respond($input === null ? ['status' => 'invalid']
            : $this->people->giveReason($this->user($request), $markId, $input['reason'], $input['recordVersion']));
    }

    public function codes(Request $request): JsonResponse
    {
        return $this->respond($this->import->codes($this->user($request)));
    }

    public function import(Request $request): JsonResponse
    {
        $input = $this->input($request, ['codes', 'rows']);

        return $this->respond($input === null ? ['status' => 'invalid'] : $this->import->import($this->user($request), $input['codes'], $input['rows']));
    }

    /**
     * @param  list<string>  $keys  sorted
     * @return array<string,mixed>|null
     */
    private function input(Request $request, array $keys): ?array
    {
        $input = $request->json()->all();

        return PeopleValues::hasExactly($input, $keys) ? $input : null;
    }

    /**
     * @param  list<string>  $keys  sorted
     * @return array<string,mixed>|null
     */
    private function versioned(Request $request, array $keys): ?array
    {
        $input = $this->input($request, $keys);

        return $input !== null && is_int($input['recordVersion']) && $input['recordVersion'] >= 0 ? $input : null;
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
