<?php

namespace App\Modules\CompanyPeople;

use finfo;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/**
 * The scanned papers themselves, encrypted on the private disk and named by the paper's id only. They are kept apart
 * from project evidence, which other companies on a project may be allowed to open.
 */
final class PersonPaperFiles
{
    public const MAX_BYTES = 5 * 1024 * 1024;

    private const DIRECTORY = 'company-people/papers';

    private const TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

    /** @return array{bytes:string,name:string,mediaType:string}|null null when the file is not an accepted one */
    public function read(UploadedFile $file): ?array
    {
        $path = $file->getRealPath();
        if (! $file->isValid() || $path === false || $file->getSize() === 0 || $file->getSize() > self::MAX_BYTES) {
            return null;
        }
        $bytes = file_get_contents($path);
        // The type comes from the bytes, never from the name or from what the browser says.
        $mediaType = $bytes === false ? false : (new finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
        if ($bytes === false || ! in_array($mediaType, self::TYPES, true)) {
            return null;
        }
        $name = trim((string) preg_replace('/[\x00-\x1F\x7F"\\\\\/]+/u', ' ', $file->getClientOriginalName()));

        return ['bytes' => $bytes, 'name' => $name === '' ? 'paper' : mb_substr($name, 0, 200), 'mediaType' => $mediaType];
    }

    public function store(string $paperId, string $bytes): void
    {
        if (! Storage::disk('local')->put($this->path($paperId), Crypt::encryptString($bytes), ['visibility' => 'private'])) {
            throw new RuntimeException('The paper could not be stored.');
        }
    }

    public function open(string $paperId, string $sha256): ?string
    {
        $stored = Storage::disk('local')->get($this->path($paperId));
        if ($stored === null) {
            return null;
        }
        try {
            $bytes = Crypt::decryptString($stored);
        } catch (DecryptException) {
            return null;
        }

        return hash_equals($sha256, hash('sha256', $bytes)) ? $bytes : null;
    }

    public function erase(string $paperId): void
    {
        Storage::disk('local')->delete($this->path($paperId));
    }

    private function path(string $paperId): string
    {
        return self::DIRECTORY.'/'.$paperId;
    }
}
