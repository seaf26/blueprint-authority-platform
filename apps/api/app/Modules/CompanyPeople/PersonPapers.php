<?php

namespace App\Modules\CompanyPeople;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** A person's papers (spec 368). HR adds, corrects and removes; HR and the person open them, and each opening is recorded. */
final readonly class PersonPapers
{
    public const SOON_DAYS = 60;

    public function __construct(private CompanyPeopleAccess $access, private CompanyPeople $people, private PersonPaperFiles $files) {}

    /** A paper is valid through its last day. */
    public static function status(?string $validUntil, CarbonImmutable $today): string
    {
        return match (true) {
            $validUntil === null => 'no-date',
            $validUntil < $today->toDateString() => 'ended',
            $validUntil <= $today->addDays(self::SOON_DAYS)->toDateString() => 'ending',
            default => 'valid',
        };
    }

    /** @return array<string,mixed> */
    public function add(User $user, string $personId, mixed $value, ?string $replacesId, ?UploadedFile $file): array
    {
        $member = $this->manager($user);
        if (isset($member['status'])) {
            return $member;
        }
        $paper = PeopleValues::paper($value);
        $read = $file === null ? null : $this->files->read($file);
        if ($paper === null || ($file !== null && $read === null) || ($read === null && $paper['number'] === null && $paper['valid_until'] === null)) {
            return ['status' => 'invalid'];
        }

        $id = (string) Str::uuid();
        try {
            $result = DB::transaction(function () use ($member, $personId, $paper, $replacesId, $read, $id): string {
                if (DB::table('company_people')->where('id', $personId)->where('company_id', $member['companyId'])->lockForUpdate()->value('id') === null) {
                    return 'inaccessible';
                }
                $old = $replacesId === null ? null : DB::table('company_person_papers')->where('id', $replacesId)->where('person_id', $personId)->first();
                if ($replacesId !== null && ($old === null || $old->state !== 'current')) {
                    return 'conflict';
                }
                if ($old !== null && $old->kind !== $paper['kind']) {
                    return 'invalid';
                }
                if ($read !== null) {
                    $this->files->store($id, $read['bytes']);
                }
                $now = now();
                if ($old !== null) {
                    DB::table('company_person_papers')->where('id', $old->id)
                        ->update(['state' => 'replaced', 'record_version' => (int) $old->record_version + 1, 'updated_at' => $now]);
                }
                DB::table('company_person_papers')->insert([
                    'id' => $id, 'company_id' => $member['companyId'], 'person_id' => $personId, 'series_id' => $old->series_id ?? $id,
                    'kind' => $paper['kind'], 'title' => $paper['title'], 'is_safety' => $paper['is_safety'],
                    'number_encrypted' => $paper['number'] === null ? null : Crypt::encryptString($paper['number']), 'valid_until' => $paper['valid_until'],
                    'file_name' => $read['name'] ?? null, 'file_media_type' => $read['mediaType'] ?? null,
                    'file_bytes' => $read === null ? null : strlen($read['bytes']), 'file_sha256' => $read === null ? null : hash('sha256', $read['bytes']),
                    'state' => 'current', 'record_version' => 1, 'created_by_account_id' => $member['accountId'], 'created_at' => $now, 'updated_at' => $now,
                ]);
                $this->access->record($member, $old === null ? 'paper-added' : 'paper-renewed', $personId, $id);

                return 'saved';
            });
        } catch (Throwable $error) {
            $this->files->erase($id);
            throw $error;
        }

        return $result === 'saved' ? $this->people->show($user, $personId) : ['status' => $result];
    }

    /**
     * Corrects the title, number or end date. A null number keeps the one on file.
     *
     * @return array<string,mixed>
     */
    public function change(User $user, string $paperId, mixed $value, int $version): array
    {
        $member = $this->manager($user);
        if (isset($member['status'])) {
            return $member;
        }
        $result = DB::transaction(function () use ($member, $paperId, $value, $version): array {
            $row = $this->locked($member['companyId'], $paperId);
            if ($row === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) $row->record_version !== $version || $row->state !== 'current') {
                return ['status' => 'conflict'];
            }
            $paper = is_array($value) ? PeopleValues::paper([...$value, 'kind' => $row->kind]) : null;
            if ($paper === null || array_key_exists('kind', $value)) {
                return ['status' => 'invalid'];
            }
            $new = ['title' => $paper['title'], 'is_safety' => $paper['is_safety'], 'valid_until' => $paper['valid_until']];
            $fields = array_keys(array_filter(
                ['title' => $row->title, 'is_safety' => (bool) $row->is_safety, 'valid_until' => $row->valid_until],
                static fn (mixed $old, string $field): bool => $old !== $new[$field], ARRAY_FILTER_USE_BOTH));
            if ($paper['number'] !== null) {
                $new['number_encrypted'] = Crypt::encryptString($paper['number']);
                $fields[] = 'number';
            }
            if ($fields !== []) {
                DB::table('company_person_papers')->where('id', $paperId)->update([...$new, 'record_version' => $version + 1, 'updated_at' => now()]);
                $this->access->record($member, 'paper-changed', (string) $row->person_id, $paperId, ['fields' => $fields]);
            }

            return ['status' => 'saved', 'personId' => (string) $row->person_id];
        });

        return $result['status'] === 'saved' ? $this->people->show($user, $result['personId']) : $result;
    }

    /**
     * Erases a paper's file and number for good. When it had replaced an older paper, the older one counts again.
     *
     * @return array<string,mixed>
     */
    public function remove(User $user, string $paperId, int $version): array
    {
        $member = $this->manager($user);
        if (isset($member['status'])) {
            return $member;
        }
        $result = DB::transaction(function () use ($member, $paperId, $version): array {
            $row = $this->locked($member['companyId'], $paperId);
            if ($row === null || $row->state === 'removed') {
                return ['status' => 'inaccessible'];
            }
            if ((int) $row->record_version !== $version) {
                return ['status' => 'conflict'];
            }
            $now = now();
            DB::table('company_person_papers')->where('id', $paperId)->update([
                'state' => 'removed', 'number_encrypted' => null, 'file_name' => null, 'file_media_type' => null, 'file_bytes' => null,
                'file_sha256' => null, 'record_version' => $version + 1, 'updated_at' => $now,
            ]);
            if ($row->state === 'current') {
                $older = DB::table('company_person_papers')->where('series_id', $row->series_id)->where('state', 'replaced')->orderByDesc('created_at')->orderByDesc('id')->first();
                if ($older !== null) {
                    DB::table('company_person_papers')->where('id', $older->id)
                        ->update(['state' => 'current', 'record_version' => (int) $older->record_version + 1, 'updated_at' => $now]);
                }
            }
            $this->access->record($member, 'paper-removed', (string) $row->person_id, $paperId);

            return ['status' => 'saved', 'personId' => (string) $row->person_id];
        });
        if ($result['status'] !== 'saved') {
            return $result;
        }
        $this->files->erase($paperId);

        return $this->people->show($user, $result['personId']);
    }

    /** @return array<string,mixed> */
    public function showNumber(User $user, string $paperId): array
    {
        [$member, $row] = $this->readable($user, $paperId);
        if ($member === null || $row === null || $row->number_encrypted === null) {
            return ['status' => 'inaccessible'];
        }
        $this->access->record($member, 'number-opened', (string) $row->person_id, $paperId);

        return ['status' => 'ok', 'data' => ['number' => Crypt::decryptString($row->number_encrypted)]];
    }

    /** @return array{status:'ready',bytes:string,name:string,mediaType:string}|array{status:'inaccessible'|'unavailable'} */
    public function file(User $user, string $paperId): array
    {
        [$member, $row] = $this->readable($user, $paperId);
        if ($member === null || $row === null || $row->file_sha256 === null) {
            return ['status' => 'inaccessible'];
        }
        $bytes = $this->files->open($paperId, $row->file_sha256);
        if ($bytes === null) {
            return ['status' => 'unavailable'];
        }
        $this->access->record($member, 'paper-opened', (string) $row->person_id, $paperId);

        return ['status' => 'ready', 'bytes' => $bytes, 'name' => $row->file_name, 'mediaType' => $row->file_media_type];
    }

    /** @return array{0:array{accountId:string,companyId:string}|null,1:?object} */
    private function readable(User $user, string $paperId): array
    {
        $member = $this->access->member($user);
        if ($member === null || ! $member['enabled']) {
            return [null, null];
        }
        $row = DB::table('company_person_papers')->where('id', $paperId)->where('company_id', $member['companyId'])->where('state', '!=', 'removed')->first();

        return $row !== null && ($member['canManage'] || $member['personId'] === (string) $row->person_id) ? [$member, $row] : [null, null];
    }

    private function locked(string $companyId, string $paperId): ?object
    {
        return DB::table('company_person_papers')->where('id', $paperId)->where('company_id', $companyId)->lockForUpdate()->first();
    }

    /** @return array{accountId:string,companyId:string}|array{status:'inaccessible'|'denied'} */
    private function manager(User $user): array
    {
        $member = $this->access->member($user);
        if ($member === null || ! $member['enabled']) {
            return ['status' => 'inaccessible'];
        }

        return $member['canManage'] ? ['accountId' => $member['accountId'], 'companyId' => $member['companyId']] : ['status' => 'denied'];
    }
}
