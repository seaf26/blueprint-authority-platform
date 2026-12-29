<?php

namespace App\Modules\DailyWorkers\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\CompanyPeople\PeopleValues;
use App\Modules\DailyWorkers\TradeRates;
use App\Modules\DailyWorkers\WorkerRegister;
use App\Modules\DailyWorkers\WorkerSheets;
use App\Modules\DailyWorkers\WorkerWeeks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** HR part 3: a contractor's daily-paid workers (spec 373). Days are counted; nothing is paid. */
final class DailyWorkersController extends Controller
{
    private const ERRORS = [
        'denied' => ['FORBIDDEN', 'This needs a role you do not have.', 403],
        'invalid' => ['VALIDATION_FAILED', 'Some of the values cannot be accepted.', 422],
        'conflict' => ['VERSION_CONFLICT', 'The record changed. Reload and try again.', 409],
        'approved' => ['DAY_APPROVED', 'This day is approved. HR can reopen it.', 409],
        'empty' => ['DAY_EMPTY', 'Nothing is saved for this day yet.', 409],
        'you-ticked' => ['YOU_TICKED', 'Whoever ticked this day cannot approve it.', 409],
        'two-sites' => ['TWO_SITES', 'A worker is ticked at another site on this day.', 409],
        'not-here' => ['WORKER_NOT_HERE', 'This worker is not on the list of this site.', 409],
        'same-number' => ['WORKER_EXISTS', 'A worker with this ID number is already on the company list.', 409],
        'same-name' => ['SAME_NAME', 'This name is already on the company list.', 409],
        'no-number' => ['NO_ID_NUMBER', 'No ID number is recorded.', 409],
        'inaccessible' => ['NOT_FOUND', 'Not available.', 404],
    ];

    public function __construct(
        private readonly WorkerSheets $sheets, private readonly WorkerWeeks $weeks,
        private readonly WorkerRegister $register, private readonly TradeRates $rates,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->respond($this->sheets->overview($this->user($request)));
    }

    public function addTrade(Request $request): JsonResponse
    {
        return $this->with($request, ['nameAr', 'nameEn'], fn (array $input): array => $this->register->addTrade($this->user($request), $input['nameAr'], $input['nameEn']));
    }

    public function addSubcontractor(Request $request): JsonResponse
    {
        return $this->with($request, ['name'], fn (array $input): array => $this->register->addSubcontractor($this->user($request), $input['name']));
    }

    public function rates(Request $request): JsonResponse
    {
        return $this->respond($this->rates->show($this->user($request)));
    }

    public function suggestRate(Request $request): JsonResponse
    {
        return $this->with($request, ['amount', 'from', 'tradeId'], fn (array $input): array => $this->rates->suggest($this->user($request), $input['tradeId'], $input['amount'], $input['from']));
    }

    public function decideRate(Request $request, string $rateId): JsonResponse
    {
        return $this->with($request, ['approve', 'recordVersion'], fn (array $input): array => $this->rates->decide($this->user($request), $rateId, $input['approve'], $input['recordVersion']));
    }

    public function addWorker(Request $request, string $placeId): JsonResponse
    {
        return $this->with($request, ['sameNameSeen', 'worker'], fn (array $input): array => $this->register->add($this->user($request), $placeId, $input['worker'], $input['sameNameSeen']));
    }

    public function findWorkers(Request $request, string $placeId): JsonResponse
    {
        return $this->with($request, ['name'], fn (array $input): array => $this->register->find($this->user($request), $placeId, $input['name']));
    }

    public function listWorker(Request $request, string $placeId, string $workerId): JsonResponse
    {
        return $this->respond($this->register->list($this->user($request), $placeId, $workerId, true));
    }

    public function unlistWorker(Request $request, string $placeId, string $workerId): JsonResponse
    {
        return $this->respond($this->register->list($this->user($request), $placeId, $workerId, false));
    }

    public function showWorker(Request $request, string $workerId): JsonResponse
    {
        return $this->respond($this->register->show($this->user($request), $workerId));
    }

    public function updateWorker(Request $request, string $workerId): JsonResponse
    {
        return $this->with($request, ['recordVersion', 'worker'], fn (array $input): array => $this->register->update($this->user($request), $workerId, $input['worker'], $input['recordVersion']));
    }

    public function showNumber(Request $request, string $workerId): JsonResponse
    {
        return $this->respond($this->register->showNumber($this->user($request), $workerId));
    }

    public function showDay(Request $request, string $placeId, string $day): JsonResponse
    {
        return $this->respond($this->sheets->show($this->user($request), $placeId, $day));
    }

    public function saveTicks(Request $request, string $placeId, string $day): JsonResponse
    {
        return $this->with($request, ['counts', 'ticks'], fn (array $input): array => $this->sheets->save($this->user($request), $placeId, $day, $input['ticks'], $input['counts']));
    }

    public function approve(Request $request, string $placeId, string $day): JsonResponse
    {
        return $this->with($request, ['recordVersion', 'twoSitesSeen'], fn (array $input): array => $this->sheets->approve($this->user($request), $placeId, $day, $input['recordVersion'], $input['twoSitesSeen']));
    }

    public function sendBack(Request $request, string $placeId, string $day): JsonResponse
    {
        return $this->with($request, ['note', 'recordVersion'], fn (array $input): array => $this->sheets->sendBack($this->user($request), $placeId, $day, $input['recordVersion'], $input['note']));
    }

    public function reopen(Request $request, string $placeId, string $day): JsonResponse
    {
        return $this->with($request, ['reason', 'recordVersion'], fn (array $input): array => $this->sheets->reopen($this->user($request), $placeId, $day, $input['recordVersion'], $input['reason']));
    }

    public function headcount(Request $request, string $placeId, string $day): JsonResponse
    {
        return $this->respond($this->sheets->headcount($this->user($request), $placeId, $day));
    }

    public function showWeek(Request $request, string $placeId, string $day): JsonResponse
    {
        return $this->respond($this->weeks->show($this->user($request), $placeId, $day));
    }

    /**
     * @param  list<string>  $keys  sorted
     * @param  callable(array<string,mixed>):array<string,mixed>  $action
     */
    private function with(Request $request, array $keys, callable $action): JsonResponse
    {
        $input = $request->json()->all();
        $accepted = PeopleValues::hasExactly($input, $keys)
            && (! in_array('recordVersion', $keys, true) || (is_int($input['recordVersion']) && $input['recordVersion'] >= 0));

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
