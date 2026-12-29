<?php

namespace App\Modules\Equipment\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Equipment\EquipmentBreakdowns;
use App\Modules\Equipment\EquipmentCareFiles;
use App\Modules\Equipment\EquipmentServices;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Breakdowns and planned maintenance of a contractor's machines (spec 376). */
final class EquipmentCareController extends Controller
{
    use AnswersEquipmentRequests {
        file as private stream;
    }

    private const MAX_FILE_BYTES = 10 * 1024 * 1024;

    public function __construct(
        private readonly EquipmentBreakdowns $breakdowns,
        private readonly EquipmentServices $services,
        private readonly EquipmentCareFiles $files,
    ) {}

    public function breakdowns(Request $request): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User ? $this->breakdowns->overview($user, $request->query('month')) : ['status' => 'inaccessible']);
    }

    public function siteBreakdowns(Request $request, string $contractId): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User ? $this->breakdowns->site($user, $contractId) : ['status' => 'inaccessible']);
    }

    public function report(Request $request): JsonResponse
    {
        $user = $request->user();
        $photo = $request->file('photo');
        $voice = $request->file('voice');
        if (! $user instanceof User || ($photo !== null && ! $this->isFile($photo)) || ($voice !== null && ! $this->isFile($voice))) {
            return $this->respond(['status' => 'invalid']);
        }

        return $this->respond($this->breakdowns->report($user, $request->except(['photo', 'voice']), $photo, $voice));
    }

    public function plan(Request $request, string $breakdownId): JsonResponse
    {
        return $this->command($request, 'plan', 1, fn (User $user, mixed $value, int $version): array => $this->breakdowns->plan($user, $breakdownId, $value, $version));
    }

    public function replace(Request $request, string $breakdownId): JsonResponse
    {
        return $this->command($request, 'replacement', 1, fn (User $user, mixed $value, int $version): array => $this->breakdowns->replace($user, $breakdownId, $value, $version));
    }

    public function fix(Request $request, string $breakdownId): JsonResponse
    {
        return $this->command($request, 'fix', 1, fn (User $user, mixed $value, int $version): array => $this->breakdowns->fix($user, $breakdownId, $value, $version));
    }

    public function services(Request $request): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $this->services->overview($user) : ['status' => 'inaccessible']);
    }

    public function saveServicePlan(Request $request, string $machineId): JsonResponse
    {
        return $this->command($request, 'plan', 0, fn (User $user, mixed $value, int $version): array => $this->services->savePlan($user, $machineId, $value, $version));
    }

    public function readMeter(Request $request, string $machineId): JsonResponse
    {
        return $this->command($request, 'reading', 0, fn (User $user, mixed $value, int $version): array => $this->services->readMeter($user, $machineId, $value));
    }

    public function planService(Request $request, string $machineId): JsonResponse
    {
        return $this->command($request, 'service', 0, fn (User $user, mixed $value, int $version): array => $this->services->planDay($user, $machineId, $value));
    }

    public function changeService(Request $request, string $serviceId): JsonResponse
    {
        return $this->command($request, 'service', 1, fn (User $user, mixed $value, int $version): array => $this->services->changeDay($user, $serviceId, $value, $version));
    }

    public function cancelService(Request $request, string $serviceId): JsonResponse
    {
        return $this->command($request, null, 1, fn (User $user, mixed $value, int $version): array => $this->services->cancel($user, $serviceId, $version));
    }

    public function recordService(Request $request, string $machineId): JsonResponse
    {
        $user = $request->user();
        /** @var mixed $sent */
        $sent = $request->file('photos') ?? [];
        $photos = is_array($sent) ? array_filter($sent, $this->isFile(...)) : [];
        if (! $user instanceof User || ! is_array($sent) || count($photos) !== count($sent)) {
            return $this->respond(['status' => 'invalid']);
        }

        return $this->respond($this->services->record($user, $machineId, $request->except('photos'), array_values($photos)));
    }

    public function file(Request $request, string $fileId): JsonResponse|StreamedResponse
    {
        $user = $request->user();

        return $this->stream($user instanceof User ? $this->files->open($user, $fileId) : ['status' => 'inaccessible']);
    }

    /** @phpstan-assert-if-true UploadedFile $file */
    private function isFile(mixed $file): bool
    {
        return $file instanceof UploadedFile && $file->isValid() && $file->getSize() > 0 && $file->getSize() <= self::MAX_FILE_BYTES;
    }
}
