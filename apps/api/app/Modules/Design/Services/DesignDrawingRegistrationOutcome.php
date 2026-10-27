<?php

namespace App\Modules\Design\Services;

use App\Modules\Design\Models\DesignDrawing;

final readonly class DesignDrawingRegistrationOutcome
{
    private function __construct(
        public string $status,
        public ?DesignDrawing $drawing,
    ) {}

    public static function created(DesignDrawing $drawing): self
    {
        return new self('created', $drawing);
    }

    public static function replayed(DesignDrawing $drawing): self
    {
        return new self('replayed', $drawing);
    }

    public static function duplicate(DesignDrawing $drawing): self
    {
        return new self('duplicate', $drawing);
    }

    public static function retryConflict(): self
    {
        return new self('retry-conflict', null);
    }

    public static function denied(): self
    {
        return new self('denied', null);
    }

    public static function forbidden(): self
    {
        return new self('forbidden', null);
    }

    public static function frozen(): self
    {
        return new self('frozen', null);
    }
}
