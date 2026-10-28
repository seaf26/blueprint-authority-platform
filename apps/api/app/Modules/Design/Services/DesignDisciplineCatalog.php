<?php

namespace App\Modules\Design\Services;

final class DesignDisciplineCatalog
{
    /** @return list<array{code: string, children?: list<string>}> */
    public function all(): array
    {
        return [
            ['code' => 'architectural'],
            ['code' => 'structural'],
            ['code' => 'mep', 'children' => ['hvac', 'fire', 'elevators', 'plumbing', 'gas', 'bms', 'medical-gases']],
            ['code' => 'low-current'],
            ['code' => 'civil'],
        ];
    }
}
