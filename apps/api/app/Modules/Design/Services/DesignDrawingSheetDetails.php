<?php

namespace App\Modules\Design\Services;

use App\Modules\Design\Models\DesignDrawing;

/**
 * The optional sheet details of a design drawing: scale, sheet size, projection and CAD reference.
 * Blank text is stored as null so an empty field never shows on screen.
 */
final class DesignDrawingSheetDetails
{
    public const FIELDS = ['scale', 'sheet_size', 'projection', 'cad_reference'];

    public const PROJECTIONS = ['first-angle', 'third-angle'];

    /** @return array<string, array<int, mixed>> */
    public static function rules(): array
    {
        return [
            'scale' => ['nullable', 'string', 'max:64'],
            'sheet_size' => ['nullable', 'string', 'max:32'],
            'projection' => ['nullable', 'string', 'in:'.implode(',', self::PROJECTIONS)],
            'cad_reference' => ['nullable', 'string', 'max:128'],
        ];
    }

    public static function clean(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }
        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array{scale: string|null, sheet_size: string|null, projection: string|null, cad_reference: string|null}
     */
    public static function fromInput(array $input): array
    {
        return [
            'scale' => self::clean($input['scale'] ?? null),
            'sheet_size' => self::clean($input['sheet_size'] ?? null),
            'projection' => self::clean($input['projection'] ?? null),
            'cad_reference' => self::clean($input['cad_reference'] ?? null),
        ];
    }

    /** @return array{scale: string|null, sheet_size: string|null, projection: string|null, cad_reference: string|null} */
    public static function of(DesignDrawing $drawing): array
    {
        return [
            'scale' => $drawing->scale === null ? null : (string) $drawing->scale,
            'sheet_size' => $drawing->sheet_size === null ? null : (string) $drawing->sheet_size,
            'projection' => $drawing->projection === null ? null : (string) $drawing->projection,
            'cad_reference' => $drawing->cad_reference === null ? null : (string) $drawing->cad_reference,
        ];
    }
}
