<?php

namespace App\Modules\ControlledEvidence\Services;

/** Public-safe result for one immutable version-ingestion attempt. */
final readonly class FileVersionUploadOutcome
{
    /** @param array<string, mixed>|null $record */
    private function __construct(
        public string $status,
        public ?array $record = null,
    ) {}

    /** @param array<string, mixed> $record */
    public static function created(array $record): self
    {
        return new self('created', $record);
    }

    /** @param array<string, mixed> $record */
    public static function replayed(array $record): self
    {
        return new self('replayed', $record);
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
