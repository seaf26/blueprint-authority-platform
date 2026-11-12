<?php

namespace App\Modules\Design\Services;

final readonly class DesignDrawingRevisionOutcome
{
    /** @param array<string, mixed>|null $record */
    private function __construct(public string $status, public ?array $record = null) {}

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

    /** @param array<string, mixed>|null $record */
    public static function duplicate(?array $record = null): self
    {
        return new self('duplicate', $record);
    }

    public static function retryConflict(): self
    {
        return new self('retry-conflict');
    }

    public static function denied(): self
    {
        return new self('denied');
    }

    public static function forbidden(): self
    {
        return new self('forbidden');
    }

    public static function evidenceUnavailable(): self
    {
        return new self('evidence-unavailable');
    }

    public static function frozen(): self
    {
        return new self('frozen');
    }

    public static function superseded(): self
    {
        return new self('superseded');
    }
}
