<?php

namespace App\Modules\ControlledEvidence\Services;

use Illuminate\Http\UploadedFile;

interface PrivateEvidenceObjectStore
{
    public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion;

    /** @return resource|false */
    public function open(string $objectVersionId, string $expectedChecksumSha256): mixed;

    /** Remove bytes only when their database metadata was not committed. */
    public function discardUncommitted(string $objectVersionId): void;
}
