<?php

namespace App\Modules\Equipment;

use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;
use Throwable;

/** Photos and voice notes of breakdowns and services (spec 376), readable only inside the machine's company. */
final readonly class EquipmentCareFiles
{
    public function __construct(private EquipmentAccess $access, private PrivateEvidenceObjectStore $objects) {}

    /**
     * Runs $work with a function that stores a file and its row; the stored files are dropped again unless $work saved.
     *
     * @param  callable(callable(UploadedFile,string,array<string,mixed>,array<string,string>):void):array{status:string,result?:array<string,mixed>}  $work
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function keeping(callable $work): array
    {
        $stored = [];
        $saved = false;
        try {
            $outcome = $work(function (UploadedFile $file, string $kind, array $member, array $owner) use (&$stored): void {
                $objectId = (string) Str::uuid();
                $stored[] = $objectId;
                $object = $this->objects->store($file, $objectId);
                DB::table('equipment_care_files')->insert($owner + [
                    'id' => (string) Str::uuid(), 'company_id' => $member['companyId'], 'kind' => $kind, 'object_version_id' => $object->objectVersionId,
                    'checksum_sha256' => $object->checksumSha256, 'media_type' => (string) $file->getMimeType(),
                    'added_by_account_id' => $member['accountId'], 'added_at' => now(),
                ]);
            });
            $saved = $outcome['status'] === 'saved';

            return $outcome;
        } finally {
            foreach ($saved ? [] : $stored as $objectId) {
                try {
                    $this->objects->discardUncommitted($objectId);
                } catch (Throwable $exception) {
                    report($exception);
                }
            }
        }
    }

    /**
     * @param  'breakdown_step_id'|'service_id'  $owner
     * @param  Collection<int,mixed>  $ids
     * @return array<string,list<array{id:string,kind:string}>> by owner id
     */
    public function of(string $owner, Collection $ids): array
    {
        return DB::table('equipment_care_files')->whereIn($owner, $ids)->orderBy('added_at')->orderBy('id')->get(['id', 'kind', $owner.' as owner_id'])
            ->groupBy('owner_id')->map(static fn (Collection $files): array => $files->map(static fn (stdClass $file): array => [
                'id' => (string) $file->id, 'kind' => (string) $file->kind,
            ])->values()->all())->all();
    }

    /** @return array{status:string,stream?:resource,mediaType?:string,filename?:string} */
    public function open(User $user, string $fileId): array
    {
        $member = $this->access->member($user);
        $file = $member === null ? null : DB::table('equipment_care_files')->where('id', $fileId)->where('company_id', $member['companyId'])->first();
        if ($file === null) {
            return ['status' => 'inaccessible'];
        }
        $stream = $this->objects->open((string) $file->object_version_id, (string) $file->checksum_sha256);

        return is_resource($stream)
            ? ['status' => 'ready', 'stream' => $stream, 'mediaType' => (string) $file->media_type, 'filename' => 'machine-'.$file->kind]
            : ['status' => 'unavailable'];
    }
}
