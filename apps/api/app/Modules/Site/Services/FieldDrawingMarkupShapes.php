<?php

namespace App\Modules\Site\Services;

/**
 * The shapes of one field-drawing markup (spec 348), checked and tidied before they are kept.
 *
 * Points are page coordinates from 0 to 1 (left/top = 0), so a markup lines up at any zoom and on any screen.
 */
final class FieldDrawingMarkupShapes
{
    public const TYPES = ['pen', 'line', 'arrow', 'rect', 'cloud', 'text', 'pin', 'measure'];

    public const COLORS = ['red', 'blue', 'green', 'orange', 'black'];

    public const MAX_SHAPES = 300;

    public const MAX_POINTS = 20000;

    private const MAX_PEN_POINTS = 2000;

    private const MAX_TEXT = 500;

    /**
     * @return list<array<string, mixed>>|null Null when anything is out of bounds or unknown.
     */
    public static function normalize(mixed $shapes): ?array
    {
        if (! is_array($shapes) || ! array_is_list($shapes) || count($shapes) > self::MAX_SHAPES) {
            return null;
        }
        $total = 0;
        $clean = [];
        foreach ($shapes as $shape) {
            $one = self::shape($shape);
            if ($one === null) {
                return null;
            }
            $total += count($one['points']);
            if ($total > self::MAX_POINTS) {
                return null;
            }
            $clean[] = $one;
        }

        return $clean;
    }

    /** @return array<string, mixed>|null */
    private static function shape(mixed $shape): ?array
    {
        if (! is_array($shape) || ! in_array($shape['type'] ?? null, self::TYPES, true)) {
            return null;
        }
        $type = $shape['type'];
        $allowed = ['type', 'points', 'color', 'width', 'text', 'number'];
        if (array_diff(array_keys($shape), $allowed) !== []) {
            return null;
        }
        $points = self::points($shape['points'] ?? null);
        $count = $points === null ? 0 : count($points);
        $fits = match ($type) {
            'pen' => $count >= 2 && $count <= self::MAX_PEN_POINTS,
            'line', 'arrow', 'rect', 'cloud', 'measure' => $count === 2,
            'text', 'pin' => $count === 1,
        };
        $color = $shape['color'] ?? 'red';
        if (! $fits || ! in_array($color, self::COLORS, true)) {
            return null;
        }

        $clean = ['type' => $type, 'points' => $points, 'color' => $color];
        if (! in_array($type, ['text', 'pin'], true)) {
            $width = $shape['width'] ?? 2;
            if (! is_int($width) || $width < 1 || $width > 12) {
                return null;
            }
            $clean['width'] = $width;
        }
        if (array_key_exists('text', $shape) || $type === 'text') {
            $text = $shape['text'] ?? null;
            if (! is_string($text) || mb_strlen($text) > self::MAX_TEXT || ($type === 'text' && trim($text) === '')) {
                return null;
            }
            $clean['text'] = trim($text);
        }
        if ($type === 'pin') {
            $number = $shape['number'] ?? null;
            if (! is_int($number) || $number < 1 || $number > 999) {
                return null;
            }
            $clean['number'] = $number;
        } elseif (array_key_exists('number', $shape)) {
            return null;
        }

        return $clean;
    }

    /** @return list<array{0: float, 1: float}>|null */
    private static function points(mixed $points): ?array
    {
        if (! is_array($points) || ! array_is_list($points)) {
            return null;
        }
        $clean = [];
        foreach ($points as $point) {
            if (! is_array($point) || ! array_is_list($point) || count($point) !== 2) {
                return null;
            }
            [$x, $y] = $point;
            if (! is_int($x) && ! is_float($x) || ! is_int($y) && ! is_float($y) || $x < 0 || $x > 1 || $y < 0 || $y > 1) {
                return null;
            }
            $clean[] = [round((float) $x, 5), round((float) $y, 5)];
        }

        return $clean;
    }
}
