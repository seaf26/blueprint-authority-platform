<?php

namespace App\Modules\Accounting;

use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** The papers behind bills, payments and petty cash (spec 370). Who may see one is decided by the record it belongs to. */
final readonly class AccountingFiles
{
    private const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

    private const MOST = 5;

    public function __construct(private PrivateEvidenceObjectStore $objects) {}

    /**
     * Stores one paper inside the caller's transaction. The caller has checked that the person may add it.
     *
     * @return array<string,mixed>
     */
    public function add(AccountingViewer $viewer, string $kind, string $ownerId, UploadedFile $file): array
    {
        $type = (string) $file->getMimeType();
        $path = $file->getRealPath();
        $checksum = $path === false ? false : hash_file('sha256', $path);
        if (! in_array($type, self::TYPES, true) || $checksum === false) {
            return ['status' => 'invalid'];
        }
        $mine = DB::table('accounting_files')->where('owner_kind', $kind)->where('owner_id', $ownerId);
        $same = (clone $mine)->where('checksum', $checksum)->value('id');
        if ($same !== null) {
            return AccountingDesk::saved((string) $same, 1);
        }
        if ((clone $mine)->count() >= self::MOST) {
            return ['status' => 'tooMany'];
        }
        $id = (string) Str::uuid();
        $stored = $this->objects->store($file, $id);
        try {
            DB::table('accounting_files')->insert(['id' => $id, 'company_id' => $viewer->companyId, 'owner_kind' => $kind, 'owner_id' => $ownerId, 'object_id' => $stored->objectVersionId,
                'checksum' => $stored->checksumSha256, 'media_type' => $type, 'added_by_account_id' => $viewer->accountId, 'created_at' => now()]);
        } catch (Throwable $error) {
            $this->objects->discardUncommitted($stored->objectVersionId);
            throw $error;
        }

        return AccountingDesk::saved($id, 1);
    }

    /** @return array<string,mixed> */
    public function open(object $file): array
    {
        $stream = $this->objects->open($file->object_id, $file->checksum);

        return is_resource($stream) ? ['status' => 'ready', 'mediaType' => $file->media_type, 'stream' => $stream] : ['status' => 'unavailable'];
    }

    /**
     * Which of these records have a paper.
     *
     * @param  list<string>  $ownerIds
     * @return list<string>
     */
    public function owners(string $kind, array $ownerIds): array
    {
        return $ownerIds === [] ? [] : DB::table('accounting_files')->where('owner_kind', $kind)->whereIn('owner_id', $ownerIds)->distinct()->pluck('owner_id')
            ->map(static fn (mixed $id): string => (string) $id)->values()->all();
    }

    /**
     * @param  list<string>  $ownerIds
     * @return array<string,list<array{id:string,mediaType:string}>>
     */
    public function listed(string $companyId, array $ownerIds): array
    {
        $files = [];
        foreach ($ownerIds === [] ? [] : DB::table('accounting_files')->where('company_id', $companyId)->whereIn('owner_id', $ownerIds)->orderBy('created_at')->get(['id', 'owner_id', 'media_type']) as $row) {
            $files[(string) $row->owner_id][] = ['id' => (string) $row->id, 'mediaType' => $row->media_type];
        }

        return $files;
    }
}
