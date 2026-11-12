<?php

namespace App\Modules\ControlledEvidence\Services;

final class PrivateEvidenceStreamCompletion
{
    public static function expectedBytes(mixed $stream): ?int
    {
        if (! is_resource($stream)) {
            return null;
        }

        $stat = fstat($stream);
        $size = is_array($stat) ? $stat['size'] : null;

        return is_int($size) && $size >= 0 ? $size : null;
    }

    public static function isComplete(mixed $stream, int|false $bytesSent, bool $connectionAborted): bool
    {
        if ($connectionAborted || ! is_int($bytesSent) || $bytesSent < 0 || ! is_resource($stream)) {
            return false;
        }

        $expectedBytes = self::expectedBytes($stream);

        return $expectedBytes !== null && $bytesSent === $expectedBytes;
    }
}
