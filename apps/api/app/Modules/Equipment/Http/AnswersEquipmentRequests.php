<?php

namespace App\Modules\Equipment\Http;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** One request shape and one set of answers for every Equipment page (specs 367, 375 and 376). */
trait AnswersEquipmentRequests
{
    /** @param  callable(User,mixed,int):array{status:string,result?:array<string,mixed>}  $action */
    private function command(Request $request, ?string $key, int $lowestVersion, callable $action): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        $expected = $key === null ? ['recordVersion'] : [$key, 'recordVersion'];
        sort($expected);
        if (! $user instanceof User || $keys !== $expected || ! is_int($input['recordVersion']) || $input['recordVersion'] < $lowestVersion) {
            return $this->respond(['status' => 'invalid']);
        }

        return $this->respond($action($user, $key === null ? null : $input[$key], $input['recordVersion']));
    }

    /** @param  array{status:string,result?:array<string,mixed>}  $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'ready', 'saved' => response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store'),
            'conflict' => $this->error('VERSION_CONFLICT', 'Someone changed this first. Reload and try again.', 409),
            'duplicate' => $this->error('DUPLICATE_CODE', 'Another machine already has this code.', 409),
            'paper-expired' => $this->error('PAPER_EXPIRED', 'A "must have" paper has ended, so this machine cannot be sent to a project.', 409),
            'place-follows' => $this->error('PLACE_FOLLOWS_BOOKING', 'This machine moves by its bookings. Its place changes when the site confirms an arrival or a return.', 409),
            'machine-booked' => $this->error('MACHINE_BOOKED', 'This machine is booked or on a site. Finish or cancel the booking first.', 409),
            'machine-busy' => $this->error('MACHINE_BUSY', 'This machine is already booked on some of these days.', 409),
            'machine-stopped' => $this->error('MACHINE_STOPPED', 'This machine is marked stopped.', 409),
            'machine-off-list' => $this->error('MACHINE_OFF_LIST', 'This machine is not on the list any more.', 409),
            'machine-not-here' => $this->error('MACHINE_NOT_HERE', 'This machine is not on this site any more.', 409),
            'service-day' => $this->error('SERVICE_DAY', 'A service is planned for this machine on some of these days.', 409),
            'rented-service' => $this->error('RENTED_SERVICE', 'The rental company services this machine, so it gets no service day here.', 409),
            'meter-lower' => $this->error('METER_LOWER', 'The hour meter is lower than the last reading. Check it, then save it again.', 409),
            'wrong-time' => $this->error('WRONG_TIME', 'This time does not fit: it is in the future, or before the machine stopped or was last fixed.', 422),
            'meter-too-low' => $this->error('METER_TOO_LOW', 'The hour meter is lower than it was on arrival.', 422),
            'locked' => $this->error('REPORT_ISSUED', 'This daily report was already sent. Correct the report to change its machines.', 409),
            'limit' => $this->error('PAPER_LIMIT_REACHED', 'This machine already has the most papers it can hold.', 422),
            'invalid' => $this->error('VALIDATION_FAILED', 'Something in this form is not allowed.', 422),
            'denied' => $this->error('FORBIDDEN', 'This is not yours to change.', 403),
            'unavailable' => $this->error('FILE_UNAVAILABLE', 'The file could not be opened.', 503),
            default => $this->error('EQUIPMENT_NOT_FOUND', 'Not found.', 404),
        };
    }

    /** @param  array{status:string,stream?:resource,mediaType?:string,filename?:string}  $result */
    private function file(array $result): JsonResponse|StreamedResponse
    {
        if ($result['status'] !== 'ready' || ! isset($result['stream'], $result['mediaType'], $result['filename'])) {
            return $this->respond(['status' => $result['status'] === 'unavailable' ? 'unavailable' : 'inaccessible']);
        }
        $stream = $result['stream'];
        $size = fstat($stream)['size'] ?? null;
        $extension = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp',
            'audio/webm' => 'webm', 'video/webm' => 'webm', 'audio/ogg' => 'ogg', 'audio/mp4' => 'm4a', 'video/mp4' => 'm4a', 'audio/x-m4a' => 'm4a',
            'audio/aac' => 'aac', 'audio/mpeg' => 'mp3', 'audio/wav' => 'wav', 'audio/x-wav' => 'wav'][$result['mediaType']] ?? 'bin';
        $ascii = Str::slug(pathinfo($result['filename'], PATHINFO_FILENAME)) ?: 'machine-paper';

        return response()->stream(function () use ($stream): void {
            try {
                fpassthru($stream);
            } finally {
                if (is_resource($stream)) {
                    fclose($stream);
                }
            }
        }, 200, array_filter([
            'Content-Type' => $result['mediaType'],
            'Content-Length' => $size === null ? null : (string) $size,
            'Content-Disposition' => 'inline; filename="'.$ascii.'.'.$extension.'"',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
        ], static fn (?string $value): bool => $value !== null));
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 503]], $status);
    }
}
