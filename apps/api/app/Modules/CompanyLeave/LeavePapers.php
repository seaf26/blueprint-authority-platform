<?php

namespace App\Modules\CompanyLeave;

use App\Models\User;
use App\Modules\CompanyPeople\PersonPaperFiles;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** The one paper of a request (spec 377): often about health, so only HR and the person open it, and each opening is recorded. */
final readonly class LeavePapers
{
    public function __construct(private LeaveRequests $requests, private LeaveAccess $access, private LeaveHistory $history, private PersonPaperFiles $files) {}

    /** @return array<string,mixed> */
    public function add(User $user, string $requestId, ?UploadedFile $file, int $version): array
    {
        $read = $file === null ? null : $this->files->read($file);
        if ($read === null) {
            return ['status' => 'invalid'];
        }
        $id = (string) Str::uuid();
        $old = null;
        try {
            $result = $this->requests->change($user, $requestId, $version, function (array $viewer, object $row) use ($read, $id, &$old): string|array {
                if (! $this->isPrivate($viewer, $row)) {
                    return 'denied';
                }
                if (! in_array($row->state, ['waiting', 'agreed', 'approved'], true)) {
                    return 'conflict';
                }
                $this->files->store($id, $read['bytes']);
                $old = $row->paper_id;

                return ['paper-added', ['paper_id' => $id, 'paper_name' => $read['name'], 'paper_media_type' => $read['mediaType'], 'paper_sha256' => hash('sha256', $read['bytes'])], null, null];
            });
        } catch (Throwable $error) {
            $this->files->erase($id);
            throw $error;
        }
        if ($result['status'] === 'ok' && $old !== null) {
            $this->files->erase((string) $old);
        }

        return $result;
    }

    /**
     * Erases the paper for good. The person can do this until the leave is approved, HR at any time.
     *
     * @return array<string,mixed>
     */
    public function remove(User $user, string $requestId, int $version): array
    {
        $old = null;
        $result = $this->requests->change($user, $requestId, $version, function (array $viewer, object $row) use (&$old): string|array {
            if (! $this->isPrivate($viewer, $row)) {
                return 'denied';
            }
            if ($row->paper_id === null || (! $viewer['isHr'] && ! in_array($row->state, ['waiting', 'agreed'], true))) {
                return 'conflict';
            }
            $old = $row->paper_id;

            return ['paper-removed', ['paper_id' => null, 'paper_name' => null, 'paper_media_type' => null, 'paper_sha256' => null], null, null];
        });
        if ($result['status'] === 'ok' && $old !== null) {
            $this->files->erase((string) $old);
        }

        return $result;
    }

    /** @return array{status:'ready',bytes:string,name:string,mediaType:string}|array{status:'inaccessible'|'unavailable'} */
    public function open(User $user, string $requestId): array
    {
        $viewer = $this->access->viewer($user);
        $row = $viewer === null ? null : DB::table('company_leave_requests')->where('company_id', $viewer['companyId'])->where('id', $requestId)->first();
        if ($row === null || $row->paper_id === null || ! $this->isPrivate($viewer, $row)) {
            return ['status' => 'inaccessible'];
        }
        $bytes = $this->files->open((string) $row->paper_id, (string) $row->paper_sha256);
        if ($bytes === null) {
            return ['status' => 'unavailable'];
        }
        $this->history->record($viewer, 'paper-opened', ['requestId' => $requestId, 'personId' => (string) $row->person_id]);

        return ['status' => 'ready', 'bytes' => $bytes, 'name' => (string) $row->paper_name, 'mediaType' => (string) $row->paper_media_type];
    }

    /** @param array{personId:?string,isHr:bool} $viewer */
    private function isPrivate(array $viewer, object $row): bool
    {
        return $viewer['isHr'] || $viewer['personId'] === $row->person_id;
    }
}
