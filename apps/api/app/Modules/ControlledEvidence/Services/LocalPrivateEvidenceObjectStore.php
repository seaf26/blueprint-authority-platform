<?php

namespace App\Modules\ControlledEvidence\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

final readonly class LocalPrivateEvidenceObjectStore implements PrivateEvidenceObjectStore
{
    private const DIRECTORY = 'controlled-evidence/originals';

    public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
    {
        $sourcePath = $file->getRealPath();
        if ($sourcePath === false || ! $file->isValid()) {
            throw new RuntimeException('The uploaded evidence file is unavailable.');
        }

        $sourceChecksum = hash_file('sha256', $sourcePath);
        if ($sourceChecksum === false) {
            throw new RuntimeException('The uploaded evidence checksum could not be calculated.');
        }

        $disk = Storage::disk('local');
        $storedPath = $disk->putFileAs(self::DIRECTORY, $file, $objectVersionId, [
            'visibility' => 'private',
        ]);
        if (! is_string($storedPath)) {
            throw new RuntimeException('The private evidence file could not be stored.');
        }

        // Windows has no Unix file modes, so the visibility read-back cannot confirm
        // privacy there; real servers run Linux, where the strict check stays.
        $privacyConfirmed = PHP_OS_FAMILY === 'Windows'
            ? $disk->setVisibility($storedPath, 'private')
            : $disk->setVisibility($storedPath, 'private') && $disk->getVisibility($storedPath) === 'private';
        if (! $privacyConfirmed) {
            $disk->delete($storedPath);
            throw new RuntimeException('The stored evidence file could not be kept private.');
        }

        $storedAbsolutePath = $disk->path($storedPath);
        $storedChecksum = hash_file('sha256', $storedAbsolutePath);
        if ($storedChecksum === false || ! hash_equals($sourceChecksum, $storedChecksum)) {
            $disk->delete($storedPath);
            throw new RuntimeException('The stored evidence bytes failed checksum verification.');
        }

        return new StoredEvidenceObjectVersion($objectVersionId, $storedChecksum);
    }

    public function discardUncommitted(string $objectVersionId): void
    {
        Storage::disk('local')->delete(self::DIRECTORY.'/'.$objectVersionId);
    }

    /** @return resource|false */
    public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
    {
        $stream = Storage::disk('local')->readStream(self::DIRECTORY.'/'.$objectVersionId);
        if (! is_resource($stream)) {
            return false;
        }
        $context = hash_init('sha256');
        while (! feof($stream)) {
            $chunk = fread($stream, 1024 * 1024);
            if ($chunk === false) {
                fclose($stream);

                return false;
            }
            hash_update($context, $chunk);
        }
        $actualChecksum = hash_final($context);
        if (! hash_equals($expectedChecksumSha256, $actualChecksum) || rewind($stream) === false) {
            fclose($stream);

            return false;
        }

        return $stream;
    }
}
