<?php

namespace App\Modules\Equipment\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Equipment\EquipmentBookings;
use App\Modules\Equipment\EquipmentDayHours;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Bookings of a contractor's machines, and their daily hours, fuel and operator (spec 375). */
final class EquipmentUseController extends Controller
{
    use AnswersEquipmentRequests;

    private const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

    public function __construct(private readonly EquipmentBookings $bookings, private readonly EquipmentDayHours $hours) {}

    public function bookings(Request $request): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $this->bookings->overview($user) : ['status' => 'inaccessible']);
    }

    public function ask(Request $request): JsonResponse
    {
        return $this->command($request, 'booking', 0, fn (User $user, mixed $value, int $version): array => $this->bookings->ask($user, $value));
    }

    public function approve(Request $request, string $bookingId): JsonResponse
    {
        return $this->command($request, 'machineId', 1, fn (User $user, mixed $value, int $version): array => $this->bookings->approve($user, $bookingId, $value, $version));
    }

    public function refuse(Request $request, string $bookingId): JsonResponse
    {
        return $this->command($request, 'reason', 1, fn (User $user, mixed $value, int $version): array => $this->bookings->refuse($user, $bookingId, $value, $version));
    }

    public function changeDates(Request $request, string $bookingId): JsonResponse
    {
        return $this->command($request, 'dates', 1, fn (User $user, mixed $value, int $version): array => $this->bookings->changeDates($user, $bookingId, $value, $version));
    }

    public function send(Request $request, string $bookingId): JsonResponse
    {
        return $this->command($request, null, 1, fn (User $user, mixed $value, int $version): array => $this->bookings->send($user, $bookingId, $version));
    }

    public function cancel(Request $request, string $bookingId): JsonResponse
    {
        return $this->command($request, null, 1, fn (User $user, mixed $value, int $version): array => $this->bookings->cancel($user, $bookingId, $version));
    }

    public function arrive(Request $request, string $bookingId): JsonResponse
    {
        return $this->move($request, $bookingId, 'arrive');
    }

    public function giveBack(Request $request, string $bookingId): JsonResponse
    {
        return $this->move($request, $bookingId, 'return');
    }

    public function photo(Request $request, string $moveId): JsonResponse|StreamedResponse
    {
        $user = $request->user();

        return $this->file($user instanceof User ? $this->bookings->openPhoto($user, $moveId) : ['status' => 'inaccessible']);
    }

    public function month(Request $request): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User ? $this->hours->month($user, $request->query('month')) : ['status' => 'inaccessible']);
    }

    public function site(Request $request, string $contractId): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User ? $this->hours->site($user, $contractId, $request->query('date')) : ['status' => 'inaccessible']);
    }

    public function reportHours(Request $request, string $contractId, string $dailyReportId): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User ? $this->hours->read($user, $contractId, $dailyReportId) : ['status' => 'inaccessible']);
    }

    public function saveReportHours(Request $request, string $contractId, string $dailyReportId): JsonResponse
    {
        return $this->command($request, 'machines', 0, fn (User $user, mixed $value, int $version): array => $this->hours->save($user, $contractId, $dailyReportId, $value, $version));
    }

    /** @param  'arrive'|'return'  $step */
    private function move(Request $request, string $bookingId, string $step): JsonResponse
    {
        $user = $request->user();
        $photo = $request->file('photo');
        $fields = $request->except('photo');
        $keys = array_keys($fields);
        sort($keys);
        if (! $user instanceof User || ! $photo instanceof UploadedFile || ! $photo->isValid() || $photo->getSize() === 0
            || $photo->getSize() > self::MAX_PHOTO_BYTES || $keys !== ['hour_meter', 'note', 'record_version']
            || ! is_string($fields['record_version']) || preg_match('/^[1-9]\d{0,8}$/', $fields['record_version']) !== 1) {
            return $this->respond(['status' => 'invalid']);
        }

        return $this->respond($this->bookings->move($user, $bookingId, $step, $fields['hour_meter'], $fields['note'], $photo, (int) $fields['record_version']));
    }
}
