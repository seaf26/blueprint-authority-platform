<?php

namespace App\Modules\Design\Services;

/**
 * The spot on the drawing a review comment is pinned to: the drawing viewer's own point (x, y, z).
 * Stored as JSON on design_comments.anchor; null when the comment is not pinned.
 */
final class DesignCommentAnchor
{
    /** @return array{x: float, y: float, z: float}|null */
    public static function fromInput(mixed $anchor): ?array
    {
        if (! is_array($anchor)) {
            return null;
        }

        return ['x' => (float) $anchor['x'], 'y' => (float) $anchor['y'], 'z' => (float) $anchor['z']];
    }

    public static function encode(?array $anchor): ?string
    {
        return $anchor === null ? null : json_encode($anchor, JSON_THROW_ON_ERROR);
    }

    /** @return array{x: float, y: float, z: float}|null */
    public static function decode(mixed $stored): ?array
    {
        if ($stored === null || $stored === '') {
            return null;
        }
        $decoded = is_array($stored) ? $stored : json_decode((string) $stored, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($decoded) || ! isset($decoded['x'], $decoded['y'], $decoded['z'])) {
            return null;
        }

        return ['x' => (float) $decoded['x'], 'y' => (float) $decoded['y'], 'z' => (float) $decoded['z']];
    }
}
