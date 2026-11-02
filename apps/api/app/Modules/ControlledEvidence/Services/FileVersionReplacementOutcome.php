<?php

namespace App\Modules\ControlledEvidence\Services;

/** Result of appending or replaying one immutable evidence replacement command. */
final readonly class FileVersionReplacementOutcome
{
    private function __construct(
        public string $status,
        public ?FileVersionMetadata $metadata = null,
    ) {}

    public static function created(FileVersionMetadata $metadata): self
    {
        return new self('created', $metadata);
    }

    public static function replayed(FileVersionMetadata $metadata): self
    {
        return new self('replayed', $metadata);
    }

    public static function retryConflict(): self
    {
        return new self('retry-conflict');
    }

    public static function denied(): self
    {
        return new self('denied');
    }
}
