<?php

namespace App\Modules\Design\Services\Autodesk;

use RuntimeException;

/** Carries only a short safe code; never include credentials, tokens or response bodies. */
final class AutodeskViewerException extends RuntimeException
{
    public function __construct(public readonly string $reason, ?\Throwable $previous = null)
    {
        parent::__construct('Autodesk viewer provider error: '.$reason, 0, $previous);
    }
}
